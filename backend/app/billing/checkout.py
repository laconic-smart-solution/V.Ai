"""Starts a Payni checkout for a signed-in workspace user and remembers it."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.billing.catalog import credit_charge, token_charge
from app.billing.currency import normalize_currency
from app.billing.exchange import SETTLEMENT_CURRENCY, thb_rate, to_thb, usd_value
from app.billing.payni import PayniClient
from app.billing.pricing import check_credit_limits, load_pricing, plan_charge
from app.core.errors import NotFoundError, ServiceUnavailableError, ValidationFailedError
from app.core.redis import Broker
from app.models import BillingPayment

_TTL = 7 * 24 * 60 * 60
_PAID = {"SUCCESS", "PAID", "COMPLETED", "COMPLETE"}


class CheckoutService:
    def __init__(self, broker: Broker, payni: PayniClient, currency: str) -> None:
        self.broker = broker
        self.payni = payni
        self.currency = currency.strip().upper() or "USD"

    async def start(
        self,
        *,
        user_id: uuid.UUID,
        username: str,
        kind: str,
        plan_id: str | None,
        model_id: str | None,
        tokens: int | None,
        amount: object | None = None,
        return_url: str | None,
        origin: str | None,
        db: AsyncSession | None = None,
    ) -> dict:
        if not self.payni.configured:
            raise ServiceUnavailableError("Payni is not configured.")
        pricing = await load_pricing(db)
        currency = self.currency if kind == "tokens" else normalize_currency(pricing.page.currency)
        try:
            if kind == "plan":
                label, amount = plan_charge(pricing.plans, plan_id or "")
            elif kind == "tokens":
                label, amount = token_charge(model_id or "", tokens or 0)
            elif kind == "credit":
                label, amount = credit_charge(amount if amount is not None else 0, currency)
                check_credit_limits(pricing.credit, amount, currency)
            else:
                raise ValueError("Choose a plan or a credit amount.")
        except ValueError as exc:
            raise ValidationFailedError(str(exc)) from exc
        reference = f"lcx-{uuid.uuid4().hex[:16]}"
        callback = _callback(return_url, origin, reference)
        # Credit pays for usage, which is counted in USD. Fixing the value now keeps later rates out of it.
        amount_usd = await usd_value(self.broker, self.payni, amount, currency) if kind == "credit" else None
        # Payni gets THB. The payment itself stays in the page currency, because credit is counted in it.
        pay_amount, pay_currency = amount, currency
        if self.payni.has_rates and currency != SETTLEMENT_CURRENCY:
            rate = await thb_rate(self.broker, self.payni, currency)
            pay_amount, pay_currency = to_thb(amount, rate), SETTLEMENT_CURRENCY
            if pay_amount <= 0:
                raise ValidationFailedError("That amount is too small to pay in THB.")
        redirect = await self.payni.create_checkout(
            amount=pay_amount, currency=pay_currency, reference=reference, callback=callback
        )
        record = {
            "reference": reference,
            "user_id": str(user_id),
            "username": username,
            "kind": kind,
            "label": label,
            "amount": f"{amount:.2f}",
            "currency": currency,
            "pay_amount": f"{pay_amount:.2f}",
            "pay_currency": pay_currency,
            "status": "PENDING",
            "redirect_url": redirect,
        }
        await self.broker.set(_key(reference), json.dumps(record), _TTL)
        if db is not None:
            db.add(
                BillingPayment(
                    user_id=user_id,
                    reference=reference,
                    kind=kind,
                    label=label,
                    amount=amount,
                    currency=currency,
                    amount_usd=amount_usd,
                    status="PENDING",
                )
            )
            await db.flush()
        return record

    async def status(self, reference: str, user_id: uuid.UUID, db: AsyncSession | None = None) -> dict:
        record = await self._owned(reference, user_id)
        if record["status"] not in _PAID:
            remote = await self.payni.payment_status(reference)
            if remote and remote.upper() in _PAID:
                record["status"] = "PAID"
                await self.broker.set(_key(reference), json.dumps(record), _TTL)
        if db is not None and record["status"] in _PAID:
            await self._mark_paid(db, reference)
        return record

    async def apply_webhook(self, reference: str, reported_status: str, db: AsyncSession | None = None) -> None:
        raw = await self.broker.get(_key(reference))
        if not raw:
            return
        record = json.loads(raw)
        remote = await self.payni.payment_status(reference)
        confirmed = (remote or "").upper()
        if confirmed in _PAID or (not remote and reported_status.upper() in _PAID and not self.payni.configured):
            record["status"] = "PAID"
            await self.broker.set(_key(reference), json.dumps(record), _TTL)
            if db is not None:
                await self._mark_paid(db, reference)

    async def list_credit_payments(self, db: AsyncSession, user_id: uuid.UUID) -> list[BillingPayment]:
        pending = (
            await db.scalars(
                select(BillingPayment).where(
                    BillingPayment.user_id == user_id,
                    BillingPayment.kind == "credit",
                    BillingPayment.status == "PENDING",
                )
            )
        ).all()
        for payment in pending:
            remote = await self.payni.payment_status(payment.reference)
            if remote and remote.upper() in _PAID:
                await self._mark_paid(db, payment.reference)
        rows = (
            await db.scalars(
                select(BillingPayment)
                .where(
                    BillingPayment.user_id == user_id,
                    BillingPayment.kind.in_(("credit", "manual_topup")),
                    BillingPayment.status.in_(("PAID", "RECEIVED")),
                )
                .order_by(BillingPayment.created_at.desc())
            )
        ).all()
        return list(rows)

    async def receive_credit(self, db: AsyncSession, user_id: uuid.UUID, reference: str, admin_id: uuid.UUID) -> BillingPayment:
        payment = await db.scalar(
            select(BillingPayment).where(
                BillingPayment.user_id == user_id,
                BillingPayment.reference == reference,
                BillingPayment.kind == "credit",
            )
        )
        if payment is None:
            raise NotFoundError("This payment was not found.")
        if payment.status == "RECEIVED":
            return payment
        if payment.status != "PAID":
            raise ValidationFailedError("This payment is not paid yet.")
        if payment.amount_usd is None:
            payment.amount_usd = await usd_value(self.broker, self.payni, payment.amount, payment.currency)
        payment.status = "RECEIVED"
        payment.received_at = datetime.now(UTC)
        payment.received_by = admin_id
        await db.flush()
        return payment

    async def _mark_paid(self, db: AsyncSession, reference: str) -> None:
        payment = await db.scalar(select(BillingPayment).where(BillingPayment.reference == reference))
        if payment is None or payment.status == "RECEIVED":
            return
        payment.status = "PAID"
        if payment.paid_at is None:
            payment.paid_at = datetime.now(UTC)
        await db.flush()

    async def _owned(self, reference: str, user_id: uuid.UUID) -> dict:
        raw = await self.broker.get(_key(reference))
        if not raw:
            raise NotFoundError("This checkout was not found.")
        record = json.loads(raw)
        if record.get("user_id") != str(user_id):
            raise NotFoundError("This checkout was not found.")
        return record


def _key(reference: str) -> str:
    return f"billing:checkout:{reference}"


def _callback(return_url: str | None, origin: str | None, reference: str) -> str | None:
    if not return_url or not origin:
        return None
    target = urlsplit(return_url)
    allowed = urlsplit(origin)
    if target.scheme not in {"http", "https"} or target.netloc != allowed.netloc or target.netloc == "":
        raise ValidationFailedError("The return address does not match this site.")
    return urlunsplit((target.scheme, target.netloc, target.path, f"checkout={reference}", ""))
