"""Payni's exchange rates, shared by the pricing page and checkout so both use the same number."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from app.billing.payni import PayniClient
from app.core.errors import ServiceUnavailableError
from app.core.redis import Broker

SETTLEMENT_CURRENCY = "THB"
_TTL = 60
# The pricing page is public, so a failing Payni is not asked again on every visit.
_FAILED_TTL = 15
_FAILED = "failed"


async def thb_rate(broker: Broker, payni: PayniClient, currency: str) -> Decimal:
    """THB for 1 unit of ``currency``. Raises ServiceUnavailableError when there is no rate."""
    if currency == SETTLEMENT_CURRENCY:
        return Decimal(1)
    key = f"billing:thb-rate:{currency}"
    cached = await broker.get(key)
    if cached == _FAILED:
        raise ServiceUnavailableError(f"The {currency} exchange rate is unavailable. Try again.")
    if cached:
        return Decimal(cached)
    try:
        rate = await payni.thb_rate(currency)
    except ServiceUnavailableError:
        await broker.set(key, _FAILED, _FAILED_TTL)
        raise
    await broker.set(key, str(rate), _TTL)
    return rate


async def usd_value(broker: Broker, payni: PayniClient, amount: Decimal, currency: str) -> Decimal:
    """What ``amount`` is worth in USD today. Raises ServiceUnavailableError when there is no rate."""
    if currency == "USD":
        return amount
    if not payni.has_rates:
        raise ServiceUnavailableError(f"Top-ups in {currency} need an exchange rate. Set PAYNI_FX_API_CODE.")
    rate = await thb_rate(broker, payni, currency)
    usd = await thb_rate(broker, payni, "USD")
    return (amount * rate / usd).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


async def per_usd(broker: Broker, payni: PayniClient, currency: str) -> Decimal:
    """Units of ``currency`` for 1 USD. Raises ServiceUnavailableError when there is no rate."""
    if currency == "USD":
        return Decimal(1)
    if not payni.has_rates:
        raise ServiceUnavailableError("Exchange rates are not set up. Set PAYNI_FX_API_CODE.")
    return await thb_rate(broker, payni, "USD") / await thb_rate(broker, payni, currency)


def to_thb(amount: Decimal, rate: Decimal) -> Decimal:
    return (amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
