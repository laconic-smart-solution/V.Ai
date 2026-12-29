import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.database.session import build_url


def _settings(**updates) -> Settings:
    base = dict(
        db_type="postgres",
        db_host="db.example",
        db_user="app",
        db_password=SecretStr("p@ss"),
        db_name="laconic_ai_workspace",
        db_port=5432,
    )
    base.update(updates)
    return Settings(**base)


def test_postgres_url_keeps_the_database_name():
    url = build_url(_settings())
    assert url.drivername == "postgresql+asyncpg"
    assert url.database == "laconic_ai_workspace"
    assert url.host == "db.example"


def test_oracle_url_uses_the_service_name():
    url = build_url(_settings(db_type="oracle", db_port=1521, db_name="LACONIC"))
    assert url.drivername == "oracle+oracledb"
    assert url.database is None
    assert url.query["service_name"] == "LACONIC"
    assert url.port == 1521


def test_oracle_identifiers_fit_12c():
    from app.models import Base

    too_long = []
    for table in Base.metadata.tables.values():
        if len(table.name) > 30:
            too_long.append(table.name)
        for column in table.columns:
            if len(column.name) > 30:
                too_long.append(f"{table.name}.{column.name}")
        for constraint in table.constraints:
            if constraint.name and len(constraint.name) > 30:
                too_long.append(constraint.name)
        for index in table.indexes:
            if index.name and len(index.name) > 30:
                too_long.append(index.name)
    assert too_long == []


def test_oracle_schema_skips_create_when_already_current():
    from app.database.bootstrap import ALEMBIC_HEAD, apply_oracle_schema

    class Result:
        def __init__(self, value):
            self.value = value

        def scalar_one(self):
            return self.value

        def scalar(self):
            return self.value

        def scalars(self):
            return ["SUPER_ADMIN", "INFRA_ADMIN", "USER", "AUDITOR"]

        def all(self):
            return []

    class Connection:
        def __init__(self):
            self.statements: list[str] = []

        def execute(self, statement, _params=None):
            sql = str(statement)
            self.statements.append(sql)
            if "user_tables" in sql:
                return Result(1)
            return Result(ALEMBIC_HEAD)

    connection = Connection()
    assert apply_oracle_schema(connection) is True
    assert all("create table" not in sql.lower() for sql in connection.statements)


def test_oracle_schema_creates_tables_when_unstamped():
    from app.database.bootstrap import apply_oracle_schema

    class Result:
        def scalar_one(self):
            return 0

        def scalar(self):
            return None

        def all(self):
            return []

        def scalars(self):
            return []

    class Connection:
        def __init__(self):
            self.statements: list[str] = []

        def execute(self, statement, _params=None):
            self.statements.append(str(statement))
            return Result()

    created: list[object] = []
    connection = Connection()

    import app.database.bootstrap as bootstrap

    original = bootstrap.Base.metadata.create_all
    bootstrap.Base.metadata.create_all = lambda conn: created.append(conn)
    try:
        assert apply_oracle_schema(connection) is False
    finally:
        bootstrap.Base.metadata.create_all = original

    assert created == [connection]
    assert any("alembic_version" in sql for sql in connection.statements)
    assert sum("INSERT INTO roles" in sql for sql in connection.statements) == 4


def test_missing_roles_are_added_and_existing_ones_kept():
    from sqlalchemy import create_engine, insert, select

    from app.database.bootstrap import seed_roles
    from app.models import Role
    from app.models.enums import ROLE_PERMISSIONS

    table = Role.__table__
    with create_engine("sqlite://").begin() as connection:
        table.create(connection)
        connection.execute(insert(table).values(name="AUDITOR", description="Ours", permissions=["users:read"]))
        assert seed_roles(connection) == ["SUPER_ADMIN", "INFRA_ADMIN", "USER"]
        assert seed_roles(connection) == []
        rows = {r.name: r for r in connection.execute(select(table))}
    assert rows["AUDITOR"].description == "Ours"
    assert rows["AUDITOR"].permissions == ["users:read"]
    assert rows["USER"].permissions == [p.value for p in ROLE_PERMISSIONS["USER"]]


@pytest.mark.parametrize("existing", [["DEVELOPER"], ["DEVELOPER", "USER"], ["USER"], []])
def test_the_developer_role_becomes_user(existing):
    import uuid

    from sqlalchemy import create_engine, insert, select

    from app.database.bootstrap import rename_developer_role, seed_roles
    from app.models import Role, User, UserRole

    roles, members = Role.__table__, UserRole.__table__
    ids = {name: uuid.uuid4() for name in existing}
    ann, bob = uuid.uuid4(), uuid.uuid4()
    with create_engine("sqlite://").begin() as connection:
        for table in (User.__table__, roles, members):
            table.create(connection)
        for name, role_id in ids.items():  # a USER role added by hand, without the permission to chat locally
            connection.execute(insert(roles).values(
                id=role_id, name=name, permissions=["coding:use"] if name == "USER" else ["coding:use", "local:sessions"]))
            connection.execute(insert(members).values(user_id=ann, role_id=role_id))  # ann has every role
        if "DEVELOPER" in ids:
            connection.execute(insert(members).values(user_id=bob, role_id=ids["DEVELOPER"]))
        for _ in range(2):
            rename_developer_role(connection)
            seed_roles(connection)
        found = {r.name: r for r in connection.execute(select(roles))}
        assert sorted(found) == ["AUDITOR", "INFRA_ADMIN", "SUPER_ADMIN", "USER"]
        assert found["USER"].permissions == ["coding:use", "local:sessions"]
        held = [(m.user_id, m.role_id) for m in connection.execute(select(members))]
    expected = {ann} if existing else set()
    if "DEVELOPER" in ids:
        expected.add(bob)
    assert sorted(held) == sorted((user, found["USER"].id) for user in expected)


def test_oracle_keeps_one_active_identity_per_user_and_kind():
    from app.models import Base

    indexes = {index.name: index for index in Base.metadata.tables["api_identities"].indexes}
    oracle_index = indexes["uq_api_id_user_kind_ora"]
    assert oracle_index.unique
    compiled = " ".join(str(expr) for expr in oracle_index.expressions)
    assert "CASE WHEN status = 'ACTIVE'" in compiled
