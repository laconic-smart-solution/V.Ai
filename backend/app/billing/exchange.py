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


def to_thb(amount: Decimal, rate: Decimal) -> Decimal:
    return (amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
