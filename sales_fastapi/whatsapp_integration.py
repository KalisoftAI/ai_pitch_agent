"""WhatsApp integration selector and Baileys API client.

The existing Meta/Wechaty gateway remains the default integration.
Baileys runs as a separate Node sidecar (WHATSAPP_API_SPEC.md) and is called
server-side only; the API key is never exposed to the frontend.
"""

from __future__ import annotations

import hashlib
import hmac
from typing import Any

import httpx
from sqlalchemy.orm import Session

from .config import settings
from .models import IntegrationSetting

INTEGRATION_KEY = "whatsapp_integration"
EXISTING = "existing"
BAILEYS = "baileys"
VALID_INTEGRATIONS = {EXISTING, BAILEYS}


def normalize_integration(value: str | None) -> str:
    v = (value or "").strip().lower()
    aliases = {
        "": EXISTING,
        "meta": EXISTING,
        "meta-cloud": EXISTING,
        "cloud": EXISTING,
        "wechaty": EXISTING,
        "gateway": EXISTING,
        "wa-web": BAILEYS,
        "whatsapp-web": BAILEYS,
        "bailey": BAILEYS,
    }
    v = aliases.get(v, v)
    if v not in VALID_INTEGRATIONS:
        raise ValueError("integration must be 'existing' or 'baileys'")
    return v


def _get_setting_row(db: Session, key: str) -> IntegrationSetting | None:
    # IntegrationSetting is a global key/value table in this project (no user_id column).
    return db.query(IntegrationSetting).filter(IntegrationSetting.key == key).first()


def get_selected_integration(db: Session, user_id: int = 0) -> str:
    # user_id accepted for API compatibility; preference is stored globally.
    row = _get_setting_row(db, INTEGRATION_KEY)
    if row and row.value:
        try:
            return normalize_integration(row.value)
        except ValueError:
            return EXISTING
    return EXISTING


def set_selected_integration(db: Session, integration: str, user_id: int = 0) -> str:
    # user_id accepted for API compatibility; preference is stored globally.
    value = normalize_integration(integration)
    row = _get_setting_row(db, INTEGRATION_KEY)
    if row is None:
        row = IntegrationSetting(key=INTEGRATION_KEY, value=value)
        db.add(row)
    else:
        row.value = value
    db.commit()
    return value


class BaileysGateway:
    def __init__(
        self,
        base_url: str | None = None,
        api_key: str | None = None,
        timeout: int | None = None,
    ):
        self.base_url = (base_url or settings.BAILEYS_API_URL).rstrip("/")
        self.api_key = api_key if api_key is not None else settings.BAILEYS_API_KEY
        self.timeout = timeout or settings.BAILEYS_TIMEOUT_SECONDS

    @property
    def configured(self) -> bool:
        return bool(self.base_url)

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["x-api-key"] = self.api_key
        return headers

    def _request(
        self, method: str, path: str, *, json: Any = None, params: dict | None = None
    ) -> Any:
        url = f"{self.base_url}{path}"
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.request(
                    method, url, headers=self._headers(), json=json, params=params
                )
        except httpx.HTTPError as exc:
            raise RuntimeError(f"Baileys API unavailable: {exc}") from exc
        if response.status_code >= 400:
            detail = response.text[:500]
            try:
                payload = response.json()
                if isinstance(payload, dict):
                    err = payload.get("error") or {}
                    detail = err.get("message") or payload.get("detail") or detail
                    # Keep the sidecar's original diagnostics (jid / IQ code / text)
                    # visible instead of collapsing everything into a generic 502.
                    if err.get("details"):
                        detail = f"{detail} | {err['details']}"
            except ValueError:
                pass
            raise RuntimeError(f"Baileys API {response.status_code}: {detail}")
        if not response.content:
            return None
        try:
            return response.json()
        except ValueError:
            return {"raw": response.text}

    def health(self) -> dict[str, Any]:
        if not self.configured:
            return {
                "available": False,
                "provider": "baileys",
                "reason": "BAILEYS_API_URL is not set",
            }
        try:
            status = self._request("GET", "/api/status")
            health = {}
            try:
                health = self._request("GET", "/health") or {}
            except Exception:
                health = {}
            return {
                "available": True,
                "provider": "baileys",
                "connected": bool((status or {}).get("connected")),
                "connection": (status or {}).get("connection"),
                "me": (status or {}).get("me"),
                "qrAvailable": bool((status or {}).get("qrAvailable")),
                "activeJobs": (status or {}).get("activeJobs", 0),
                "uptimeSeconds": (status or {}).get("uptimeSeconds")
                or (health or {}).get("uptimeSeconds"),
            }
        except Exception as exc:  # noqa: BLE001 - health is best-effort
            return {
                "available": False,
                "provider": "baileys",
                "error": f"{type(exc).__name__}: {exc}",
            }

    def status(self) -> dict[str, Any]:
        return self._request("GET", "/api/status") or {}

    def qr(self) -> dict[str, Any]:
        return self._request("GET", "/api/qr") or {}

    def session_clear(self) -> dict[str, Any]:
        return self._request("POST", "/api/session/clear") or {}

    def check_number(self, number: str) -> dict[str, Any]:
        return self._request("POST", "/api/numbers/check", json={"number": number}) or {}

    def send_message(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", "/api/messages/send", json=payload) or {}

    def send_text(
        self, to: str, text: str, *, idempotency_key: str | None = None
    ) -> dict[str, Any]:
        """Send a text message; ``idempotency_key`` is honoured by the GCS-backed sidecar."""
        payload: dict[str, Any] = {"to": to, "message": text}
        if idempotency_key:
            payload["options"] = {"idempotencyKey": idempotency_key}
        return self.send_message(payload)

    def bulk_send(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", "/api/messages/bulk", json=payload) or {}

    def jobs(self) -> dict[str, Any]:
        return self._request("GET", "/api/jobs") or {}

    def job(self, job_id: str) -> dict[str, Any]:
        return self._request("GET", f"/api/jobs/{job_id}") or {}

    def cancel_job(self, job_id: str) -> dict[str, Any]:
        return self._request("POST", f"/api/jobs/{job_id}/cancel") or {}


def verify_baileys_webhook_signature(raw_body: bytes, signature: str) -> bool:
    """Verify Baileys webhook signature.

    The reference server uses HMAC-SHA256(body, API_KEY) when API_KEY is set.
    Accept either raw hex or `sha256=<hex>`. If no secret is configured, accept.
    """
    secret = (settings.BAILEYS_WEBHOOK_SECRET or settings.BAILEYS_API_KEY or "").strip()
    if not secret:
        return True
    digest = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    expected = f"sha256={digest}"
    provided = (signature or "").strip()
    return hmac.compare_digest(expected, provided) or hmac.compare_digest(digest, provided)
