"""An admin creates a user: sign-in account at the authorize server, role and starting credit in one step."""

import json
import uuid
from contextlib import asynccontextmanager
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import current_user, get_db, workspace_service
from app.api.v1 import users as users_api
from app.billing.credits import credit_status, ensure_credit
from app.core.config import Settings
from app.core.errors import InsufficientCreditError
from app.database.bootstrap import seed_roles
from app.main import create_app
from app.models import (
    AuditLog,
    Base,
    BillingPayment,
    Department,
    PricingSection,
    Role,
    UsageRecord,
    User,
    UserRole,
)
from app.schemas.users import UserCreate
from app.security.authorize_server import AuthorizeServerClient

ADMIN = uuid.uuid4()
NEW = {"employee_id": "E9", "username": "ada", "email": "Ada@example.com", "display_name": "Ada Lovelace"}


class Workspaces:
    async def provision_for(self, user, *, actor_id, ctx):
        return SimpleNamespace(id=uuid.uuid4())


@asynccontextmanager
async def server(monkeypatch, answer=None, *, auth_mode="sso"):
    """The API on an empty database, with ``answer`` in place of the authorize server."""
    engine = create_async_engine("sqlite+aiosqlite://")
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    asked: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append({"path": request.url.path, **json.loads(request.content)})
        return answer or httpx.Response(200, json={"data": {"userId": 77, "email": NEW["email"], "otpVerified": False}})

    async def database():
        async with sessions.begin() as db:
            yield db

    monkeypatch.setattr(users_api, "authorize_client", lambda _container: AuthorizeServerClient(
        "https://auth.example/v1", "ctu", transport=httpx.MockTransport(handler)))
    app = create_app()
    app.state.container = SimpleNamespace(broker=None, settings=Settings(_env_file=None, auth_mode=auth_mode))
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(id=ADMIN, permissions={"users:write"})
    app.dependency_overrides[get_db] = database
    app.dependency_overrides[workspace_service] = Workspaces
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all, tables=[m.__table__ for m in (
                Department, User, Role, UserRole, BillingPayment, AuditLog, UsageRecord, PricingSection)])
            await conn.run_sync(seed_roles)
        async with sessions.begin() as db:
            db.add(User(id=ADMIN, username="admin", employee_id="admin", display_name="Admin", email="admin@example.com"))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1") as client:
            yield client, sessions, asked
    finally:
        await engine.dispose()


async def test_creates_the_sign_in_account_the_user_and_the_credit(monkeypatch):
    async with server(monkeypatch) as (client, sessions, asked):
        r = await client.post("/users", json={**NEW, "password": "long-enough", "credit_amount": "12.50"})
        assert r.status_code == 201, r.text
        assert r.json()["roles"] == ["USER"] and r.json()["verification_required"] is True
        assert "long-enough" not in r.text
        assert len(asked) == 1 and asked[0]["path"].endswith("/sign-up")
        assert (asked[0]["username"], asked[0]["firstName"], asked[0]["lastName"]) == ("ada", "Ada", "Lovelace")
        async with sessions() as db:
            user = await db.scalar(select(User).where(User.username == "ada"))
            assert (user.external_subject, user.auth_provider, user.password_hash) == ("77", "sso", None)
            assert (await credit_status(db, user.id)).balance == Decimal("12.50")
            await ensure_credit(db, user.id)
            audits = (await db.scalars(select(AuditLog))).all()
            assert {a.action for a in audits} == {"user.create", "user.sso_account_create", "billing.manual_topup"}
            assert "long-enough" not in str([a.details for a in audits])


async def test_without_credit_nobody_can_chat(monkeypatch):
    async with server(monkeypatch) as (client, sessions, asked):
        r = await client.post("/users", json={**NEW, "credit_amount": "0"})
        assert r.status_code == 201 and r.json()["verification_required"] is False
        assert asked == []  # no password: the person already has a sign-in account
        async with sessions() as db:
            assert await db.scalar(select(func.count()).select_from(BillingPayment)) == 0
            for user_id in (uuid.UUID(r.json()["id"]), ADMIN):
                assert (await credit_status(db, user_id)).exhausted is True
                with pytest.raises(InsufficientCreditError):
                    await ensure_credit(db, user_id)


@pytest.mark.parametrize("change", [
    {"username": "admin"}, {"employee_id": "admin"}, {"email": "ADMIN@example.com"}, {"department_code": "NOPE"},
    {"username": "ab"}, {"credit_amount": "100001"}, {"credit_amount": "-5"}, {"password": "short"}, {"roles": ["SUPER_ADMIN"]},
])
async def test_what_can_be_refused_is_refused_before_the_account_is_made(monkeypatch, change):
    async with server(monkeypatch) as (client, sessions, asked):
        r = await client.post("/users", json={**NEW, "password": "long-enough", **change})
        assert r.status_code in (403, 409, 422), r.text
        assert asked == []
        async with sessions() as db:
            assert await db.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.parametrize(("answer", "status", "words"), [
    (409, 409, "leave the password empty"),
    (400, 422, "Password is too simple"),  # not 401, which would sign the admin out
])
async def test_a_refusal_by_the_authorize_server_creates_nothing(monkeypatch, answer, status, words):
    message = "Password is too simple" if answer == 400 else "Email already exists."
    async with server(monkeypatch, httpx.Response(answer, json={"message": message})) as (client, sessions, _):
        r = await client.post("/users", json={**NEW, "password": "long-enough", "credit_amount": "5"})
        assert r.status_code == status and words in r.json()["error"]["message"]
        async with sessions() as db:
            assert await db.scalar(select(func.count()).select_from(User)) == 1


async def test_without_an_authorize_server_the_password_is_kept_here(monkeypatch):
    async with server(monkeypatch, auth_mode="dev") as (client, sessions, asked):
        assert (await client.post("/users", json={**NEW, "password": "long-enough"})).status_code == 201
        assert asked == []
        async with sessions() as db:
            assert (await db.scalar(select(User).where(User.username == "ada"))).password_hash


def test_the_old_role_name_from_installed_apps_still_works():
    assert UserCreate(**NEW, roles=["DEVELOPER"]).roles == ["USER"]


async def test_a_received_top_up_without_a_date_still_counts(monkeypatch):
    async with server(monkeypatch) as (_client, sessions, _):
        async with sessions.begin() as db:
            db.add(BillingPayment(user_id=ADMIN, kind="credit", amount=Decimal("5.00"), label="old", reference="old",
                                  status="RECEIVED", currency="USD", received_at=None))
        async with sessions() as db:
            credit = await credit_status(db, ADMIN)
            assert (credit.balance, credit.exhausted) == (Decimal("5.00"), False)
