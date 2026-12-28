import json
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_db
from app.billing.checkout import CheckoutService
from app.billing.credits import credit_balance, manual_topup
from app.billing.exchange import usd_value
from app.billing.payni import PayniClient
from app.billing.pricing import DEFAULTS
from app.core.errors import ServiceUnavailableError, ValidationFailedError
from app.core.redis import InMemoryBroker
from app.main import create_app
from app.models import AuditLog, Base, BillingPayment, PricingSection, UsageRecord, User


class FakePayni:
    """Payni's two endpoints, with the calls it received."""

    def __init__(self, rate: object = 4.62, status: int = 200) -> None:
        self.rate, self.status = rate, status
        self.checkouts: list[dict] = []
        self.rate_calls: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if "/exchange-rates/" in request.url.path:
            self.rate_calls.append(request)
            code = request.url.path.rsplit("/", 1)[1]
            rate = 33.0 if code == "USD" else self.rate
            return httpx.Response(self.status, json={"data": {
                "baseCurrency": "THB", "rates": [{"currencyCode": code, "rate": rate}],
            }})
        self.checkouts.append(json.loads(request.read()))
        return httpx.Response(200, json={"data": {"url": "https://payni.example/pay"}})

    def client(self, code: str = "fx-test") -> PayniClient:
        return PayniClient("https://payni.example", "app", "secret", fx_api_code=code,
                           transport=httpx.MockTransport(self))


@pytest.fixture
async def sessions():
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=[
            User.__table__, BillingPayment.__table__, PricingSection.__table__, AuditLog.__table__, UsageRecord.__table__,
        ])
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


async def start(sessions, payni: PayniClient, currency: str, amount: str = "100") -> tuple[dict, list[BillingPayment]]:
    async with sessions.begin() as db:
        await db.merge(PricingSection(section="page", content={**DEFAULTS["page"], "currency": currency}))
        await db.flush()
        record = await CheckoutService(InMemoryBroker(), payni, "USD").start(
            user_id=uuid.uuid4(), username="alice", kind="credit", plan_id=None, model_id=None, tokens=None,
            amount=Decimal(amount), return_url=None, origin=None, db=db,
        )
        return record, list(await db.scalars(select(BillingPayment)))


async def test_cny_is_sent_as_thb_and_kept_as_cny_credit(sessions):
    fake = FakePayni()
    record, rows = await start(sessions, fake.client(), "CNY")
    assert (fake.checkouts[0]["amount"], fake.checkouts[0]["currencyCode"]) == (462.0, "THB")
    assert fake.rate_calls[0].headers["X-Api-Code"] == "fx-test"
    assert (record["pay_amount"], record["pay_currency"]) == ("462.00", "THB")
    # 100 CNY x 4.62 / 33.00
    assert [(r.amount, r.currency, r.amount_usd) for r in rows] == [(Decimal("100"), "CNY", Decimal("14"))]


@pytest.mark.parametrize("fake", [
    FakePayni(status=404), FakePayni(status=401), FakePayni(status=503),
    FakePayni(rate=0), FakePayni(rate=None), FakePayni(rate="NaN"),
])
async def test_checkout_is_refused_without_a_rate(sessions, fake):
    with pytest.raises(ServiceUnavailableError):
        await start(sessions, fake.client(), "CNY")
    assert fake.checkouts == []


async def test_thb_is_sent_unchanged(sessions):
    fake = FakePayni()
    _, rows = await start(sessions, fake.client(), "THB", "330")
    assert (fake.checkouts[0]["amount"], fake.checkouts[0]["currencyCode"]) == (330.0, "THB")
    assert rows[0].amount_usd == Decimal("10")


async def test_without_a_code_usd_works_and_other_credit_is_refused(sessions):
    fake = FakePayni()
    await start(sessions, fake.client(code=""), "USD")
    assert (fake.checkouts[0]["amount"], fake.checkouts[0]["currencyCode"]) == (100.0, "USD")
    with pytest.raises(ServiceUnavailableError):
        await start(sessions, fake.client(code=""), "CNY")
    assert len(fake.checkouts) == 1
    assert fake.rate_calls == []


async def test_balance_counts_every_currency_in_usd(sessions):
    fake, user = FakePayni(), uuid.uuid4()
    broker, payni = InMemoryBroker(), fake.client()

    def payment(reference: str, amount: str, currency: str, status: str, usd: str | None = None) -> BillingPayment:
        return BillingPayment(
            user_id=user, reference=reference, kind="credit", label="", amount=Decimal(amount), currency=currency,
            amount_usd=usd and Decimal(usd), status=status,
            received_at=datetime.now(UTC) - timedelta(hours=1) if status == "RECEIVED" else None,
        )

    async with sessions.begin() as db:
        db.add(User(id=user, username="u", employee_id="u", display_name="u", email="u@example.com"))
        db.add(PricingSection(section="page", content={**DEFAULTS["page"], "currency": "CNY"}))
        db.add_all([
            payment("old-usd", "10", "USD", "RECEIVED"),
            payment("cny", "100", "CNY", "RECEIVED", "14"),
            payment("old-cny", "50", "CNY", "PAID"),
        ])
        await db.flush()
        assert await credit_balance(db, user) == Decimal("24.00")
        # Paid before the USD value was stored: it is converted when an admin receives it.
        await CheckoutService(broker, payni, "USD").receive_credit(db, user, "old-cny", user)
        assert await credit_balance(db, user) == Decimal("31.00")
        with pytest.raises(ValidationFailedError):
            await manual_topup(db, user_id=user, amount=Decimal("10"), request_id=uuid.uuid4(), admin_id=user)

        async def to_usd(amount: Decimal, currency: str) -> Decimal:
            return await usd_value(broker, payni, amount, currency)

        await manual_topup(db, user_id=user, amount=Decimal("100"), request_id=uuid.uuid4(), admin_id=user, to_usd=to_usd)
        assert await credit_balance(db, user) == Decimal("45.00")


async def test_an_amount_worth_no_thb_is_refused(sessions):
    fake = FakePayni(rate=0.01)
    with pytest.raises(ValidationFailedError):
        await start(sessions, fake.client(), "MMK", "0.01")
    assert fake.checkouts == []


async def test_public_rate_is_cached_and_null_when_payni_fails(sessions, monkeypatch):
    fake = FakePayni()
    monkeypatch.setattr("app.api.v1.billing._payni", lambda container: fake.client())

    async def database():
        async with sessions() as db:
            yield db

    async with sessions.begin() as db:
        db.add(PricingSection(section="page", content={**DEFAULTS["page"], "currency": "CNY"}))
    app = create_app()
    app.dependency_overrides[get_db] = database
    app.state.container = SimpleNamespace(broker=InMemoryBroker())
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        for _ in range(2):
            body = (await client.get("/api/v1/billing/exchange-rate")).json()
            assert (body["currency"], body["base_currency"], Decimal(body["rate"])) == ("CNY", "THB", Decimal("4.62"))
            assert round(Decimal(body["per_usd"]), 4) == Decimal("7.1429")
        assert len(fake.rate_calls) == 2
        fake.status = 503
        app.state.container.broker = InMemoryBroker()
        response = await client.get("/api/v1/billing/exchange-rate")
        assert response.status_code == 200
        assert (response.json()["rate"], response.json()["per_usd"]) == (None, None)
