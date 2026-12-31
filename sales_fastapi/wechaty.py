"""Unified WhatsApp transport client (Wechaty / Baileys gateway, WAHA, Meta Cloud).

All outbound calls degrade gracefully when a gateway or feature flag is
unavailable, and inbound webhooks are verified via constant-time HMAC-SHA256.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
from typing import Any

import httpx

from .config import settings

META_GRAPH_BASE = "https://graph.facebook.com/v21.0"


def _digits_only(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 10 and digits[0] in "6789":
        return "91" + digits
    return digits


class WechatyGateway:
    """Unified WhatsApp gateway supporting Wechaty/Baileys Node bridge, WAHA, and Meta Cloud."""

    def __init__(
        self,
        base_url: str | None = None,
        token: str | None = None,
        timeout: int | None = None,
        waha_url: str | None = None,
        waha_api_key: str | None = None,
        waha_session: str | None = None,
    ):
        self.base_url = (base_url or settings.WECHATY_GATEWAY_URL).rstrip("/")
        self.token = token if token is not None else settings.WECHATY_GATEWAY_TOKEN
        self.timeout = timeout or settings.WECHATY_TIMEOUT_SECONDS
        self.waha_url = (waha_url if waha_url is not None else settings.WAHA_API_URL).rstrip("/")
        self.waha_api_key = waha_api_key if waha_api_key is not None else settings.WAHA_API_KEY
        self.waha_session = waha_session or settings.WAHA_SESSION or "default"

    @property
    def meta_configured(self) -> bool:
        return bool(settings.WHATSAPP_API_KEY and settings.WHATSAPP_PHONE_NUMBER_ID)

    @property
    def waha_configured(self) -> bool:
        return bool(self.waha_url)

    @property
    def active_provider(self) -> str:
        mode = (settings.WHATSAPP_TRANSPORT or "auto").strip().lower()
        if mode == "meta" and self.meta_configured:
            return "meta-cloud"
        if mode == "waha" and self.waha_configured:
            return "waha"
        if mode in {"baileys", "wechaty"}:
            return mode
        if self.meta_configured:
            return "meta-cloud"
        if self.waha_configured:
            return "waha"
        return "gateway"

    @property
    def available(self) -> bool:
        return bool(
            settings.WHATSAPP_ENABLED
            and (self.meta_configured or self.waha_configured or self.base_url)
        )

    def _headers(self) -> dict[str, str]:
        return {"x-gateway-token": self.token} if self.token else {}

    def _waha_headers(self) -> dict[str, str]:
        return {"X-Api-Key": self.waha_api_key} if self.waha_api_key else {}

    def health(self) -> dict[str, Any]:
        provider = self.active_provider
        if provider == "meta-cloud":
            return {"available": True, "provider": "meta-cloud"}
        if provider == "waha":
            return self._waha_health()
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.get(f"{self.base_url}/health")
                response.raise_for_status()
                return {"available": True, **response.json()}
        except Exception as exc:  # noqa: BLE001 - status endpoint must not raise
            return {"available": False, "provider": provider, "error": type(exc).__name__}

    def _waha_health(self) -> dict[str, Any]:
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.get(
                    f"{self.waha_url}/api/sessions/{self.waha_session}",
                    headers=self._waha_headers(),
                )
                response.raise_for_status()
                data = response.json()
            status = str(data.get("status") or "").upper()
            return {
                "available": True,
                "provider": "waha",
                "session": self.waha_session,
                "status_text": status,
                "logged_in": status == "WORKING",
                "qr_available": status in {"SCAN_QR_CODE", "STARTING"},
                "engine": data.get("engine", "baileys"),
            }
        except Exception as exc:  # noqa: BLE001
            return {"available": False, "provider": "waha", "error": type(exc).__name__}

    def qr(self) -> dict[str, Any]:
        """Fetch pairing QR code and session status from WAHA or Wechaty/Baileys gateway."""
        provider = self.active_provider
        if provider == "meta-cloud":
            return {
                "available": True,
                "provider": "meta-cloud",
                "logged_in": True,
                "qr": "",
                "qr_data_url": "",
                "status": "meta-cloud-no-qr-needed",
            }
        if provider == "waha":
            health = self._waha_health()
            if not health.get("available"):
                return {**health, "qr": "", "qr_data_url": "", "status": "waha-offline"}
            if health.get("logged_in"):
                return {**health, "qr": "", "qr_data_url": "", "status": "logged-in"}
            try:
                with httpx.Client(timeout=self.timeout) as client:
                    response = client.get(
                        f"{self.waha_url}/api/{self.waha_session}/auth/qr",
                        params={"format": "image"},
                        headers=self._waha_headers(),
                    )
                    response.raise_for_status()
                    ctype = (response.headers.get("content-type") or "").lower()
                    qr_data_url = ""
                    qr_text = ""
                    if "image/" in ctype:
                        encoded = base64.b64encode(response.content).decode("ascii")
                        qr_data_url = f"data:{ctype.split(';')[0]};base64,{encoded}"
                    else:
                        data = response.json()
                        qr_text = str(data.get("value") or data.get("qr") or "")
                        if data.get("data"):
                            mime = data.get("mimetype") or "image/png"
                            qr_data_url = f"data:{mime};base64,{data['data']}"
                    return {
                        **health,
                        "qr": qr_text,
                        "qr_data_url": qr_data_url,
                        "status": "scan_qr",
                    }
            except Exception as exc:  # noqa: BLE001
                return {
                    **health,
                    "qr": "",
                    "qr_data_url": "",
                    "status": f"qr_error:{type(exc).__name__}",
                }

        try:
            with httpx.Client(timeout=self.timeout) as client:
                h_resp = client.get(f"{self.base_url}/health")
                h_data = h_resp.json() if h_resp.status_code == 200 else {}
                qr_resp = client.get(f"{self.base_url}/qr", headers=self._headers())
                if qr_resp.status_code == 200:
                    q_data = qr_resp.json()
                    return {
                        "available": True,
                        "provider": h_data.get("mode", "gateway"),
                        "logged_in": bool(h_data.get("logged_in")),
                        "qr": str(q_data.get("qr") or ""),
                        "qr_data_url": str(q_data.get("qr_data_url") or ""),
                        "status": str(
                            q_data.get("status") or h_data.get("status_text") or "scan_qr"
                        ),
                    }
                return {
                    "available": bool(h_resp.status_code == 200),
                    "provider": h_data.get("mode", "gateway"),
                    "logged_in": bool(h_data.get("logged_in")),
                    "qr": "",
                    "qr_data_url": "",
                    "status": str(h_data.get("status_text") or "no-qr"),
                }
        except Exception as exc:  # noqa: BLE001
            return {
                "available": False,
                "provider": "gateway",
                "logged_in": False,
                "qr": "",
                "qr_data_url": "",
                "status": f"offline:{type(exc).__name__}",
            }

    def send_text(self, to: str, text: str) -> dict[str, Any]:
        provider = self.active_provider
        if provider == "meta-cloud":
            return self._send_meta(to, text)
        if provider == "waha":
            return self._send_waha(to, text)
        with httpx.Client(timeout=self.timeout) as client:
            response = client.post(
                f"{self.base_url}/send",
                json={"to": to, "text": text},
                headers=self._headers(),
            )
            response.raise_for_status()
            return response.json()

    def send_image(self, to: str, caption: str, image_url: str) -> dict[str, Any]:
        """Send an image attachment with caption through the active WhatsApp transport."""
        if not image_url:
            return self.send_text(to, caption)
        provider = self.active_provider
        if provider == "meta-cloud":
            return self._send_meta(to, caption, image_url=image_url)
        if provider == "waha":
            return self._send_waha(to, caption, image_url=image_url)
        with httpx.Client(timeout=self.timeout) as client:
            response = client.post(
                f"{self.base_url}/send",
                json={"to": to, "text": caption, "image_url": image_url},
                headers=self._headers(),
            )
            response.raise_for_status()
            return response.json()

    def _send_waha(self, to: str, text: str, *, image_url: str = "") -> dict[str, Any]:
        digits = _digits_only(to) or to
        chat_id = digits if "@" in digits else f"{digits}@c.us"
        endpoint = "/api/sendImage" if image_url else "/api/sendText"
        payload: dict[str, Any] = {"session": self.waha_session, "chatId": chat_id}
        if image_url:
            payload["file"] = {"url": image_url}
            payload["caption"] = text
        else:
            payload["text"] = text
        with httpx.Client(timeout=self.timeout) as client:
            response = client.post(
                f"{self.waha_url}{endpoint}",
                json=payload,
                headers=self._waha_headers(),
            )
            response.raise_for_status()
            data = response.json()
        msg_id = str(data.get("id") or data.get("_data", {}).get("id", "") or "")
        return {
            "id": msg_id,
            "to": to,
            "text": text,
            "image_url": image_url,
            "status": "sent",
            "provider": "waha",
        }

    def _send_meta(self, to: str, text: str, *, image_url: str = "") -> dict[str, Any]:
        url = f"{META_GRAPH_BASE}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
        headers = {"Authorization": f"Bearer {settings.WHATSAPP_API_KEY}"}
        if image_url:
            payload: dict[str, Any] = {
                "messaging_product": "whatsapp",
                "to": to,
                "type": "image",
                "image": {"link": image_url, "caption": text},
            }
        else:
            payload = {
                "messaging_product": "whatsapp",
                "to": to,
                "type": "text",
                "text": {"body": text},
            }
        with httpx.Client(timeout=self.timeout) as client:
            response = client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            result = response.json()
        message_id = (result.get("messages") or [{}])[0].get("id", "")
        return {
            "id": message_id,
            "to": to,
            "text": text,
            "image_url": image_url,
            "status": "sent",
            "provider": "meta-cloud",
        }

    def simulate_inbound(self, payload: dict[str, Any]) -> dict[str, Any]:
        with httpx.Client(timeout=self.timeout) as client:
            response = client.post(
                f"{self.base_url}/simulate/inbound",
                json=payload,
                headers=self._headers(),
            )
            response.raise_for_status()
            return response.json()


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str | None = None) -> bool:
    """Constant-time HMAC-SHA256 check. Returns True when no secret is configured."""
    secret = secret if secret is not None else settings.WECHATY_WEBHOOK_SECRET
    if not secret:
        return True
    expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")
