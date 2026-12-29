"""A new user gets the Greeting project and chat once, and its prompt when Claude can answer."""

import asyncio
import uuid
from decimal import Decimal

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import event, func, select
from sqlalchemy.dialects import oracle, postgresql
from sqlalchemy.ext.asyncio import create_async_engine

from app.billing.credits import manual_topup
from app.core.config import Settings
from app.core.container import Container
from app.core.redis import InMemoryBroker
from app.database import session as database_session
from app.litellm.gateway import StaticGateway
from app.main import create_app
from app.models import AuditLog, Base, CodingSession, Project, SessionEvent, User
from app.schemas.users import UserCreate
from app.security.secrets import InMemorySecretStore
from app.users import greeting
from app.users.service import UserService
from app.workspaces.service import WorkspaceService
from tests.fakes import FakeAgentClientFactory

KEY = {"api_key": "sk-ant-" + "x" * 30}


@pytest.fixture
async def container(tmp_path, monkeypatch):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'db.sqlite'}")
    event.listen(engine.sync_engine, "connect", lambda c, _: c.execute("PRAGMA journal_mode=WAL"))
    monkeypatch.setattr(database_session, "create_engine", lambda _settings: engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    settings = Settings(_env_file=None, environment="test", auth_mode="dev", auth_secret_key=SecretStr("k" * 40),
                        workspaces_root=tmp_path / "ws", backups_root=tmp_path / "backups",
                        secrets_dir=tmp_path / "secrets", runtime_require_isolation=False)
    c = Container.build(settings, broker=InMemoryBroker(), gateway=StaticGateway(),
                        client_factory=FakeAgentClientFactory(), secrets=InMemorySecretStore())
    await c.startup(sweeper=False)
    yield c
    await c.shutdown()


async def make_user(container, name, **extra):
    async with container.database.session() as db:
        users = UserService(db, WorkspaceService(db, container.runtime, container.settings))
        user = await users.create(UserCreate(employee_id=name, username=name, email=f"{name}@example.com",
                                             display_name=name, **extra), actor_id=None)
        return user.id


@pytest.fixture
async def admin(container):
    token, _ = container.auth.issue(str(await make_user(container, "boss", roles=["SUPER_ADMIN"])))
    app = create_app(container.settings, container, run_sweeper=False)
    app.state.container = container
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1",
                                 headers={"Authorization": f"Bearer {token}"}) as client:
        yield client


async def rows(container, model, *where):
    async with container.database.session() as db:
        return list((await db.scalars(select(model).where(*where))).all())


async def approve(admin, user_id, status="APPROVED"):
    r = await admin.patch(f"/users/{user_id}", json={"claude_access_eligible": status})
    assert r.status_code == 200, r.text


async def test_approval_makes_one_chat_and_the_prompt_waits_for_key_and_credit(container, admin):
    user_id = await make_user(container, "ada")
    assert await rows(container, CodingSession) == []
    await approve(admin, user_id)
    [project], [chat] = await rows(container, Project), await rows(container, CodingSession)
    assert (project.name, chat.title, chat.project_id, chat.user_id) == ("Greeting", "Greeting", project.id, user_id)

    assert await greeting.send_greetings(container) == 0  # no key, no credit
    assert (await admin.put(f"/users/{user_id}/claude-key", json=KEY)).status_code == 200
    assert await greeting.send_greetings(container) == 0  # no credit
    async with container.database.session() as db:

        await manual_topup(db, user_id=user_id, amount=Decimal(5), request_id=uuid.uuid4(), admin_id=None)
    # Two API processes checking at the same moment send it once.
    assert sum(await asyncio.gather(*(greeting.send_greetings(container) for _ in range(2)))) == 1

    for _ in range(200):
        events = await rows(container, SessionEvent, SessionEvent.session_id == chat.id)
        if any(e.type == "session_completed" for e in events):
            break
        await asyncio.sleep(0.02)
    assert [e.data["content"] for e in events if e.type == "user_message"] == ['Hello, reply only the word "Hello"']
    assert any(e.type == "assistant_message" for e in events)
    assert await greeting.send_greetings(container) == 0
    assert "reply only" not in str([a.details for a in await rows(container, AuditLog)])


async def test_it_happens_only_once(container, admin):
    user_id = await make_user(container, "ada")
    await approve(admin, user_id)
    await approve(admin, user_id)
    await approve(admin, user_id, "DENIED")
    await approve(admin, user_id)
    [chat] = await rows(container, CodingSession)
    token, _ = container.auth.issue(str(user_id))
    r = await admin.delete(f"/sessions/{chat.id}", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 204
    await approve(admin, user_id, "DENIED")
    await approve(admin, user_id)
    assert len(await rows(container, CodingSession)) == len(await rows(container, Project)) == 1


async def test_a_user_created_as_approved_gets_it_and_a_similar_chat_is_left_alone(container, admin):
    user_id = await make_user(container, "ada", claude_access_eligible="APPROVED")
    [chat] = await rows(container, CodingSession)
    async with container.database.session() as db:
        db.add(CodingSession(user_id=user_id, workspace_id=chat.workspace_id, project_id=chat.project_id,
                             location="server", title="Greeting", status="CREATED", model=chat.model,
                             permission_mode="default"))
        (await db.get(User, user_id)).claude_key_hint = "abcd"
    async with container.database.session() as db:
        assert [s.id for s in await greeting._waiting(db)] == [chat.id]
        assert await db.scalar(select(func.count()).select_from(CodingSession)) == 2


async def test_the_query_has_no_boolean_test_that_oracle_refuses():
    asked = []

    class Db:
        async def scalars(self, stmt):
            asked.append(stmt)
            return type("R", (), {"all": lambda _self: []})()

    await greeting._waiting(Db())
    assert "is_active = 1" in str(asked[0].compile(dialect=oracle.dialect(), compile_kwargs={"literal_binds": True}))
    assert "is_active" in str(asked[0].compile(dialect=postgresql.asyncpg.dialect()))
