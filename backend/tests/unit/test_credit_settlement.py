"""A paid top-up reaches the balance by itself, exactly once."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import current_user, get_db
from app.billing.checkout import CheckoutService
from app.billing.credits import credit_balance
from app.billing.payni import PayniClient
from app.billing.settler import settle_open_payments
from app.core.redis import InMemoryBroker
from app.main import create_app
from app.models import AuditLog, Base, BillingPayment, PricingSection, UsageRecord, User


class FakePayni:
    def __init__(self):
        self.completed: set[str] = set()
        self.asked: list[str] = []
        self.down = False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.read())
        if self.down:
            return httpx.Response(503)
        if request.url.path.endswith("/payment/status"):
            self.asked.append(body["transId"])
            status = "COMPLETED" if body["transId"] in self.completed else "PENDING"
            return httpx.Response(200, json={"data": {"status": status}})
        return httpx.Response(200, json={"data": {"url": "https://payni.example/pay"}})


@pytest.fixture
async def shop(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all, tables=[
            User.__table__, BillingPayment.__table__, PricingSection.__table__, AuditLog.__table__, UsageRecord.__table__,
        ])
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    payni, broker = FakePayni(), InMemoryBroker()
    client = PayniClient("https://payni.example", "app", "secret", transport=httpx.MockTransport(payni))
    buyer, other = uuid.uuid4(), uuid.uuid4()
    async with sessions.begin() as db:
        for uid, name in ((buyer, "buyer"), (other, "other")):
            db.add(User(id=uid, username=name, employee_id=name, display_name=name, email=name + "@example.com"))
    signed_in = SimpleNamespace(id=buyer, username="buyer")

    async def database():
        async with sessions.begin() as db:
            yield db

    app = create_app()
    app.state.container = SimpleNamespace(broker=broker, settings=SimpleNamespace(payni_currency="USD"))
    app.dependency_overrides[current_user] = lambda: signed_in
    app.dependency_overrides[get_db] = database
    monkeypatch.setattr("app.api.v1.billing._payni", lambda container: client)

    async def balance(user=buyer):
        async with sessions() as db:
            return await credit_balance(db, user)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1") as http:
        yield SimpleNamespace(
            http=http, payni=payni, sessions=sessions, buyer=buyer, other=other, signed_in=signed_in, balance=balance,
            broker=broker, database=SimpleNamespace(session=sessions.begin), checkout=CheckoutService(broker, client, "USD"),
        )
    await engine.dispose()


async def buy(shop, amount="25.50") -> str:
    started = await shop.http.post("/billing/checkout", json={"kind": "credit", "amount": amount})
    assert started.status_code == 200, started.text
    return started.json()["reference"]


async def test_a_paid_top_up_is_added_once_and_listed(shop):
    reference = await buy(shop)
    assert (await shop.http.get(f"/billing/checkout/{reference}")).json()["status"] == "PENDING"
    assert await shop.balance() == 0
    assert (await shop.http.get("/billing/payments")).json()[0]["status"] == "PENDING"

    shop.payni.completed.add(reference)
    for _ in range(2):
        assert (await shop.http.get(f"/billing/checkout/{reference}")).json()["status"] == "PAID"
        await shop.http.post("/billing/payni/webhook", json={"transactionId": reference, "status": "COMPLETED"})
        await settle_open_payments(shop.database, shop.checkout)
    assert await shop.balance() == Decimal("25.50")

    (row,) = (await shop.http.get("/billing/payments")).json()
    assert (row["reference"], row["amount"], row["currency"], row["status"]) == (reference, "25.50", "USD", "RECEIVED")
    async with shop.sessions() as db:
        (entry,) = (await db.scalars(select(AuditLog))).all()
    assert (entry.action, entry.details["reference"]) == ("billing.credit_topup", reference)


async def test_a_false_webhook_adds_nothing(shop):
    reference = await buy(shop)
    sent = await shop.http.post("/billing/payni/webhook", json={"transactionId": reference, "status": "SUCCESS"})
    assert sent.status_code == 200
    assert await shop.balance() == 0


async def test_the_webhook_alone_is_enough(shop):
    reference = await buy(shop)
    shop.payni.completed.add(reference)
    await shop.http.post("/billing/payni/webhook", json={"transactionId": reference, "status": "COMPLETED"})
    assert await shop.balance() == Decimal("25.50")


async def test_a_closed_page_is_caught_up_without_asking_payni_all_the_time(shop):
    reference = await buy(shop)
    assert await settle_open_payments(shop.database, shop.checkout) == 0
    assert await settle_open_payments(shop.database, shop.checkout) == 0
    assert shop.payni.asked == [reference]

    shop.payni.completed.add(reference)
    await shop.broker.delete(f"billing:asked:{reference}")  # the wait is over
    assert await settle_open_payments(shop.database, shop.checkout) == 1
    assert await shop.balance() == Decimal("25.50")


async def test_old_payments_still_wait_for_an_admin(shop):
    now = datetime.now(UTC)

    def row(reference, status, usd, age):
        return BillingPayment(user_id=shop.buyer, reference=reference, kind="credit", label="", amount=Decimal(5),
                              currency="USD", amount_usd=usd, status=status, created_at=now - age, updated_at=now)

    async with shop.sessions.begin() as db:
        db.add_all([
            row("already-paid", "PAID", Decimal(5), timedelta(hours=1)),  # may have been added by hand
            row("no-usd-value", "PENDING", None, timedelta(hours=1)),
            row("abandoned", "PENDING", Decimal(5), timedelta(days=9)),
        ])
    shop.payni.completed |= {"already-paid", "no-usd-value", "abandoned"}
    assert await settle_open_payments(shop.database, shop.checkout) == 1
    assert shop.payni.asked == ["no-usd-value"]
    assert await shop.balance() == 0
    listed = {p["reference"]: p["status"] for p in (await shop.http.get("/billing/payments")).json()}
    assert listed == {"already-paid": "PAID", "no-usd-value": "PAID"}


async def test_an_unpaid_top_up_can_be_paid_for_30_minutes_then_is_cancelled(shop):
    reference = await buy(shop)

    async def look(age):
        async with shop.sessions.begin() as db:
            await db.execute(update(BillingPayment).values(created_at=datetime.now(UTC) - age))
        await shop.broker.delete(f"billing:asked:{reference}")
        await settle_open_payments(shop.database, shop.checkout)
        (row,) = (await shop.http.get("/billing/payments")).json()
        return row["status"], row["pay_url"], bool(row["pay_before"])

    assert await look(timedelta(minutes=29)) == ("PENDING", "https://payni.example/pay", True)
    shop.payni.down = True  # Payni cannot say whether it was paid
    assert await look(timedelta(minutes=31)) == ("PENDING", None, False)
    shop.payni.down = False
    assert await look(timedelta(minutes=31)) == ("CANCELLED", None, False)
    assert await shop.balance() == 0

    # Payni's page may still have been open. That money is not lost, and is added once.
    shop.payni.completed.add(reference)
    for _ in range(2):
        assert await look(timedelta(minutes=40)) == ("RECEIVED", None, False)
    assert await shop.balance() == Decimal("25.50")


async def test_people_only_see_their_own_payments(shop):
    reference = await buy(shop)
    shop.signed_in.id = shop.other
    assert (await shop.http.get("/billing/payments")).json() == []
    assert (await shop.http.get(f"/billing/checkout/{reference}")).status_code == 404
