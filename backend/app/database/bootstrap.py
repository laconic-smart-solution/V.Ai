"""Create the application tables on a database that cannot replay the PostgreSQL migrations, and the rows every database needs."""

from __future__ import annotations

from sqlalchemy import Connection, delete, insert, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.billing.pricing import rename_brand, seed_pricing
from app.core.config import Settings
from app.models import Base, Role, UserRole
from app.models.enums import ROLE_PERMISSIONS, RoleName

ALEMBIC_HEAD = "f7c24b9e6d13"

_ROLE_DESCRIPTIONS = {
    RoleName.SUPER_ADMIN: "Full administrative access",
    RoleName.INFRA_ADMIN: "Manage workspaces, runtimes and usage",
    RoleName.USER: "Use personal workspace, projects and coding sessions",
    RoleName.AUDITOR: "Read-only access to users, usage and audit logs",
}

_VERSION_TABLE = text("select count(*) from user_tables where table_name = 'ALEMBIC_VERSION'")
_VERSION = text("select max(version_num) from alembic_version")
_CREATE_VERSION = text(
    "begin execute immediate 'create table alembic_version (version_num varchar2(32) not null)'; "
    "exception when others then if sqlcode != -955 then raise; end if; end;"
)
_CLEAR_VERSION = text("delete from alembic_version")
_STAMP_VERSION = text("insert into alembic_version (version_num) values (:version)")


def seed_roles(connection: Connection) -> list[str]:
    """Insert the system roles that are missing and return their names. Existing roles stay as they are.

    Nobody can register or be created without them ("Unknown role").
    """
    table = Role.__table__
    found = set(connection.execute(select(table.c.name)).scalars())
    missing = [role for role in ROLE_PERMISSIONS if role.value not in found]
    for role in missing:
        connection.execute(insert(table).values(
            name=role.value, description=_ROLE_DESCRIPTIONS[role],
            permissions=[p.value for p in ROLE_PERMISSIONS[role]], is_system=True,
        ))
    return [role.value for role in missing]


def rename_developer_role(connection: Connection) -> None:
    """Turn the old DEVELOPER role into USER, also where someone already added a USER role by hand.

    Runs before ``seed_roles``, which would otherwise add an empty USER role next to DEVELOPER.
    """
    roles, members = Role.__table__, UserRole.__table__
    found = {row.name: row for row in connection.execute(
        select(roles.c.id, roles.c.name, roles.c.permissions).where(roles.c.name.in_(("DEVELOPER", "USER")))).all()}
    old, new = found.get("DEVELOPER"), found.get("USER")
    if old is not None and new is None:
        connection.execute(update(roles).where(roles.c.id == old.id).values(name=RoleName.USER.value))
        return
    if new is None:
        return
    needed = [p.value for p in ROLE_PERMISSIONS[RoleName.USER]]
    permissions = list(dict.fromkeys([*(new.permissions or []), *needed]))
    if permissions != list(new.permissions or []):
        connection.execute(update(roles).where(roles.c.id == new.id).values(permissions=permissions))
    if old is not None:
        has_new = select(members.c.user_id).where(members.c.role_id == new.id)
        connection.execute(delete(members).where(members.c.role_id == old.id, members.c.user_id.in_(has_new)))
        connection.execute(update(members).where(members.c.role_id == old.id).values(role_id=new.id))
        connection.execute(delete(roles).where(roles.c.id == old.id))


def oracle_revision(connection) -> str | None:
    """Current stamped revision, or None when Oracle has no version table yet."""
    if not connection.execute(_VERSION_TABLE).scalar_one():
        return None
    version = connection.execute(_VERSION).scalar()
    return str(version) if version else None


def apply_oracle_schema(connection) -> bool:
    """Create missing Oracle tables. Returns True when the stamp was already current.

    ``create_all`` asks Oracle about every table, index, and constraint. On this
    database that check takes many minutes, so a deploy that is already stamped
    at the current revision does not repeat it.
    """
    if oracle_revision(connection) == ALEMBIC_HEAD:
        # Databases stamped before roles were seeded here are still missing them.
        seed_roles(connection)
        return True
    Base.metadata.create_all(connection)
    rename_developer_role(connection)
    seed_roles(connection)
    # create_all only handles missing tables, not new columns on existing ones.
    if connection.execute(text(
        "select count(*) from user_tab_columns where table_name = 'BILLING_PAYMENTS' and column_name = 'TIMEZONE'"
    )).scalar_one() == 0:
        connection.execute(text("alter table billing_payments add (timezone varchar2(64 char))"))
    if connection.execute(text(
        "select count(*) from user_tab_columns where table_name = 'BILLING_PAYMENTS' and column_name = 'AMOUNT_USD'"
    )).scalar_one() == 0:
        connection.execute(text("alter table billing_payments add (amount_usd number(14, 4))"))
    for table in ("coding_sessions", "projects"):
        if connection.execute(text(
            "select count(*) from user_tab_columns where table_name = :name and column_name = 'DELETED_AT'"
        ), {"name": table.upper()}).scalar_one() == 0:
            connection.execute(text(f"alter table {table} add (deleted_at timestamp with time zone)"))
    seed_pricing(connection)
    rename_brand(connection)
    connection.execute(_CREATE_VERSION)
    connection.execute(_CLEAR_VERSION)
    connection.execute(_STAMP_VERSION, {"version": ALEMBIC_HEAD})
    return False


async def ensure_oracle_schema(engine: AsyncEngine, settings: Settings) -> None:
    if settings.db_type != "oracle":
        return
    async with engine.begin() as conn:
        await conn.run_sync(apply_oracle_schema)
