import json
import uuid
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_db
from app.billing.checkout import CheckoutService
from app.billing.payni import PayniClient
from app.billing.pricing import DEFAULTS
from app.core.errors import ServiceUnavailableError, ValidationFailedError
from app.core.redis import InMemoryBroker
from app.main import create_app
from app.models import Base, BillingPayment, PricingSection, User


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
            return httpx.Response(self.status, json={"data": {
                "baseCurrency": "THB", "rates": [{"currencyCode": code, "rate": self.rate}],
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
            User.__table__, BillingPayment.__table__, PricingSection.__table__,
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
    assert [(r.amount, r.currency) for r in rows] == [(Decimal("100"), "CNY")]


@pytest.mark.parametrize("fake", [
    FakePayni(status=404), FakePayni(status=401), FakePayni(status=503),
    FakePayni(rate=0), FakePayni(rate=None), FakePayni(rate="NaN"),
])
async def test_checkout_is_refused_without_a_rate(sessions, fake):
    with pytest.raises(ServiceUnavailableError):
        await start(sessions, fake.client(), "CNY")
    assert fake.checkouts == []


async def test_thb_needs_no_rate_and_no_code_keeps_the_page_currency(sessions):
    fake = FakePayni()
    await start(sessions, fake.client(), "THB")
    await start(sessions, fake.client(code=""), "CNY")
    assert [(c["amount"], c["currencyCode"]) for c in fake.checkouts] == [(100.0, "THB"), (100.0, "CNY")]
    assert fake.rate_calls == []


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
        assert len(fake.rate_calls) == 1
        fake.status = 503
        app.state.container.broker = InMemoryBroker()
        response = await client.get("/api/v1/billing/exchange-rate")
        assert response.status_code == 200
        assert response.json()["rate"] is None
