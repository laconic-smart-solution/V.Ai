"""Hosted Payni checkout. Same call the property system uses."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

import httpx

from app.core.config import Settings
from app.core.errors import ServiceUnavailableError


class PayniClient:
    @classmethod
    def from_settings(cls, settings: Settings) -> PayniClient:
        return cls(
            settings.payni_base_url,
            settings.payni_app_id,
            settings.payni_app_secret.get_secret_value(),
            fx_api_code=settings.payni_fx_api_code.get_secret_value(),
        )

    def __init__(
        self, base_url: str, app_id: str, app_secret: str, *, fx_api_code: str = "",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = _normalize_base(base_url)
        self.app_id = app_id.strip()
        self.app_secret = app_secret.strip()
        self.fx_api_code = fx_api_code.strip()
        self._transport = transport

    @property
    def configured(self) -> bool:
        return bool(self.base_url and self.app_id and self.app_secret)

    @property
    def has_rates(self) -> bool:
        return bool(self.base_url and self.fx_api_code)

    async def thb_rate(self, currency: str) -> Decimal:
        """THB for 1 unit of ``currency``."""
        unavailable = f"The {currency} exchange rate is unavailable. Try again."
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=5) as client:
                response = await client.get(
                    f"{self.base_url}/external/exchange-rates/{currency}", headers={"X-Api-Code": self.fx_api_code}
                )
            response.raise_for_status()
            data = response.json()["data"]
            rate = next(Decimal(str(r["rate"])) for r in data["rates"] if r["currencyCode"] == currency)
            base = data["baseCurrency"]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, StopIteration, InvalidOperation) as exc:
            raise ServiceUnavailableError(unavailable) from exc
        if base != "THB" or not rate.is_finite() or rate <= 0:
            raise ServiceUnavailableError(unavailable)
        return rate

    async def create_checkout(self, *, amount: Decimal, currency: str, reference: str, callback: str | None) -> str:
        body: dict[str, object] = {
            "id": self.app_id,
            "apiSecret": self.app_secret,
            "amount": float(amount),
            "currencyCode": currency,
            "referenceNo": reference,
        }
        if callback:
            body["callback"] = callback
        data = await self._post("/external/generate-redirect-url", body)
        url = str(data.get("url") or "").strip()
        if not url:
            raise ServiceUnavailableError("Payni did not return a checkout link.")
        return url

    async def payment_status(self, reference: str) -> str | None:
        try:
            data = await self._post(
                "/external/payment/status",
                {"id": self.app_id, "apiSecret": self.app_secret, "transId": reference},
            )
        except ServiceUnavailableError:
            return None
        status = data.get("status")
        return str(status).strip() if status else None

    async def _post(self, path: str, body: dict[str, object]) -> dict:
        if not self.configured:
            raise ServiceUnavailableError("Payni is not configured.")
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=20) as client:
                response = await client.post(self.base_url + path, json=body)
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError("Payni is unavailable. Try again.") from exc
        if response.status_code >= 400:
            raise ServiceUnavailableError("Payni could not start this payment.")
        payload = response.json()
        data = payload.get("data") if isinstance(payload, dict) else None
        if isinstance(data, dict):
            return data
        if isinstance(payload, dict) and (payload.get("url") or payload.get("status")):
            return payload
        raise ServiceUnavailableError("Payni returned an unexpected reply.")


def _normalize_base(raw: str) -> str:
    base = raw.strip().rstrip("/")
    if not base:
        return ""
    if base.endswith("/api/v1"):
        return base
    if base.endswith("/api"):
        return base + "/v1"
    return base + "/api/v1"
