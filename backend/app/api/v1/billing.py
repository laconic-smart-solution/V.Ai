"""Pay for a workspace plan or a credit top-up through Payni."""

from __future__ import annotations

from contextlib import suppress
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import AliasChoices, BaseModel, Field

from app.api.deps import ContainerDep, CurrentUser, DbDep
from app.billing.checkout import CheckoutService, pay_before
from app.billing.credits import pricing_currency
from app.billing.exchange import SETTLEMENT_CURRENCY, per_usd, thb_rate
from app.billing.payni import PayniClient
from app.core.errors import ServiceUnavailableError
from app.schemas.common import ERROR_RESPONSES

router = APIRouter(prefix="/billing", tags=["billing"], responses=ERROR_RESPONSES)


class CheckoutIn(BaseModel):
    kind: Literal["plan", "tokens", "credit"]
    plan_id: str | None = Field(default=None, max_length=40)
    model_id: Literal["haiku-5-5", "sonnet-5-6", "opus-5-6", "sonnet-5-5", "opus-5-5"] | None = None
    tokens: int | None = Field(default=None, ge=1, le=100_000_000)
    amount: Decimal | None = Field(default=None, ge=1, le=100_000)
    return_url: str | None = None


class CheckoutOut(BaseModel):
    reference: str
    redirect_url: str
    amount: str
    currency: str
    label: str
    status: str
    # What Payni charges. Missing on checkouts started before these fields existed.
    pay_amount: str | None = None
    pay_currency: str | None = None


class PaymentOut(BaseModel):
    reference: str
    kind: str
    label: str
    amount: str
    currency: str
    # RECEIVED: in the balance. PAID: paid, waiting for an administrator. PENDING: Payni has not confirmed it yet.
    # CANCELLED: not paid in time.
    status: str
    created_at: datetime
    # Only while the payment can still be made.
    pay_url: str | None = None
    pay_before: datetime | None = None


class ExchangeRateOut(BaseModel):
    currency: str
    base_currency: str = SETTLEMENT_CURRENCY
    # THB for 1 unit of ``currency``; null when it is not set up or Payni has no rate.
    rate: Decimal | None = None
    # Units of ``currency`` for 1 USD. The app shows costs and credit, which are kept in USD, with it.
    per_usd: Decimal | None = None


class WebhookIn(BaseModel):
    transaction_id: str | None = Field(
        default=None, validation_alias=AliasChoices("transactionId", "transaction_id", "transId", "trans_id")
    )
    status: str = ""


def _payni(container: ContainerDep) -> PayniClient:
    return PayniClient.from_settings(container.settings)


def _service(container: ContainerDep) -> CheckoutService:
    return CheckoutService(container.broker, _payni(container), container.settings.payni_currency)


def _checkout_out(record: dict) -> CheckoutOut:
    return CheckoutOut(**{name: record.get(name) for name in CheckoutOut.model_fields})


@router.get("/exchange-rate", response_model=ExchangeRateOut, summary="Rates of the pricing page currency")
async def exchange_rate(container: ContainerDep, db: DbDep) -> ExchangeRateOut:
    """Public, like the pricing page that shows it."""
    currency = await pricing_currency(db)
    payni = _payni(container)
    out = ExchangeRateOut(currency=currency)
    with suppress(ServiceUnavailableError):
        out.per_usd = await per_usd(container.broker, payni, currency)
    with suppress(ServiceUnavailableError):
        if currency == SETTLEMENT_CURRENCY or payni.has_rates:
            out.rate = await thb_rate(container.broker, payni, currency)
    return out


@router.get("/payments", response_model=list[PaymentOut], summary="My top-ups and payments, newest first")
async def my_payments(user: CurrentUser, container: ContainerDep, db: DbDep) -> list[PaymentOut]:
    service = _service(container)
    rows = []
    for p in await service.list_own_payments(db, user.id):
        pay_url = await service.pay_url(p)
        rows.append(PaymentOut(
            reference=p.reference, kind=p.kind, label=p.label, amount=f"{p.amount:.2f}", currency=p.currency,
            status=p.status,
            created_at=p.created_at if p.created_at.tzinfo else p.created_at.replace(tzinfo=UTC),
            pay_url=pay_url,
            pay_before=pay_before(p) if pay_url else None,
        ))
    return rows


@router.post("/checkout", response_model=CheckoutOut, summary="Start a Payni checkout for the signed-in user")
async def start_checkout(
    body: CheckoutIn, request: Request, user: CurrentUser, container: ContainerDep, db: DbDep
) -> CheckoutOut:
    record = await _service(container).start(
        user_id=user.id,
        username=user.username,
        kind=body.kind,
        plan_id=body.plan_id,
        model_id=body.model_id,
        tokens=body.tokens,
        amount=body.amount,
        return_url=body.return_url,
        origin=request.headers.get("origin"),
        db=db,
    )
    return _checkout_out(record)


@router.get("/checkout/{reference}", response_model=CheckoutOut, summary="Read a checkout, refreshing Payni status")
async def checkout_status(reference: str, user: CurrentUser, container: ContainerDep, db: DbDep) -> CheckoutOut:
    record = await _service(container).status(reference, user.id, db)
    return _checkout_out(record)


@router.post("/payni/webhook", summary="Payni payment-status callback")
async def payni_webhook(body: WebhookIn, container: ContainerDep, db: DbDep) -> dict[str, str]:
    reference = (body.transaction_id or "").strip()
    if reference:
        await _service(container).apply_webhook(reference, body.status, db)
    return {"status": "ok"}
