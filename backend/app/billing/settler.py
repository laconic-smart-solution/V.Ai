"""Adds paid top-ups to balances when the buyer closed the page and Payni's callback did not arrive."""

from __future__ import annotations

import asyncio
import logging

from app.billing.checkout import CheckoutService
from app.database.session import Database

log = logging.getLogger(__name__)

SETTLE_SECONDS = 30


async def settle_open_payments(database: Database, checkout: CheckoutService) -> int:
    """Returns how many payments were found paid."""
    async with database.session() as db:
        references = await checkout.due_references(db)
    paid = 0
    for reference in references:
        if await checkout.is_paid(reference):
            async with database.session() as db:
                await checkout.settle(db, reference)
            paid += 1
    return paid


async def settle_loop(database: Database, checkout: CheckoutService) -> None:
    while True:
        await asyncio.sleep(SETTLE_SECONDS)
        try:
            await settle_open_payments(database, checkout)
        except Exception:
            log.exception("checking open payments failed")
