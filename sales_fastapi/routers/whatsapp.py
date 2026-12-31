"""WhatsApp channel (dual integration).

Existing integration: Meta Cloud / Wechaty gateway (default, backward compatible).
New integration: Baileys WhatsApp Web sidecar (WHATSAPP_API_SPEC.md), proxied
server-side so the Baileys API key is never exposed to the frontend.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..governance.audit import log_event
from ..models import Contact, User, WhatsAppMessage
from ..schemas import (
    WhatsAppInbound,
    WhatsAppMessageOut,
    WhatsAppSendRequest,
    WhatsAppSendResponse,
)
from ..security import get_current_user
from ..services import infer_intent
from ..wechaty import WechatyGateway, verify_webhook_signature
from ..whatsapp_integration import (
    BAILEYS,
    EXISTING,
    BaileysGateway,
    get_selected_integration,
    normalize_integration,
    set_selected_integration,
)

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])


class IntegrationSelectIn(BaseModel):
    integration: str = Field(..., min_length=1, max_length=32)


def _existing_status(db: Session, user: User) -> dict[str, Any]:
    gateway = WechatyGateway()
    return {
        "enabled": settings.WHATSAPP_ENABLED,
        "gateway_url": gateway.base_url,
        "provider": gateway.active_provider,
        "daily_cap": min(49, max(1, int(settings.WHATSAPP_DAILY_CAP or 49))),
        "queued": db.query(WhatsAppMessage).filter(WhatsAppMessage.user_id == user.id).count(),
        "gateway": gateway.health(),
    }


def _baileys_status() -> dict[str, Any]:
    gateway = BaileysGateway()
    status = gateway.health()
    return {
        "configured": gateway.configured,
        "api_url": gateway.base_url,
        "gateway": status,
    }


@router.get("/status")
def whatsapp_status(
    integration: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    selected = (
        normalize_integration(integration) if integration else get_selected_integration(db, user.id)
    )
    payload = _existing_status(db, user)
    payload["integration"] = selected
    payload["selected_integration"] = selected
    payload["baileys"] = _baileys_status()
    return payload


@router.get("/integration")
def get_integration(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    selected = get_selected_integration(db, user.id)
    return {"integration": selected, "selected": selected, "options": [EXISTING, BAILEYS]}


@router.post("/integration")
def set_integration(
    payload: IntegrationSelectIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        selected = set_selected_integration(db, payload.integration, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    log_event(
        db,
        action="whatsapp.integration.select",
        actor_user_id=user.id,
        resource_type="whatsapp",
        resource_id=selected,
        ip_address=request.client.host if request.client else "",
        detail={"integration": selected},
        commit=True,
    )
    return {"integration": selected, "selected": selected}


@router.get("/qr")
def whatsapp_qr(user: User = Depends(get_current_user)):
    gateway = WechatyGateway()
    return {
        "enabled": settings.WHATSAPP_ENABLED,
        "daily_cap": min(49, max(1, int(settings.WHATSAPP_DAILY_CAP or 49))),
        **gateway.qr(),
    }


@router.get("/messages", response_model=list[WhatsAppMessageOut])
def list_messages(
    limit: int = 50,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(WhatsAppMessage)
        .filter(WhatsAppMessage.user_id == user.id)
        .order_by(WhatsAppMessage.created_at.desc())
        .limit(max(1, min(limit, 200)))
        .all()
    )


def _mirror_whatsapp(
    user_id: int,
    to: str,
    text: str,
    status: str,
    source_ref: str,
    *,
    message_id: str = "",
    channel: str = "whatsapp",
    campaign_id: int = 0,
) -> None:
    """Mirror a REAL send into journey_events on a separate session.

    Never fabricates delivery/read states: only the status actually recorded by
    the gateway is used. Failure cannot affect the send response.
    """
    from ..sales_activity import track_activity_safe

    digits = re.sub(r"\D", "", str(to or ""))[-10:]
    track_activity_safe(
        user_id=user_id,
        activity_type="whatsapp",
        event="whatsapp_message",
        channel=channel,
        outcome=status or "sent",
        detail=(text or "")[:1000],
        source_ref=source_ref,
        meta={
            "phone": str(to or ""),
            "phone_key": digits,
            "message_id": message_id,
            "campaign_id": campaign_id,
        },
        stage="interest",
    )


def _send_via_existing(
    payload: WhatsAppSendRequest, request: Request, user: User, db: Session
) -> WhatsAppSendResponse:
    if not settings.WHATSAPP_ENABLED:
        raise HTTPException(status_code=503, detail="WhatsApp channel is disabled")
    gateway = WechatyGateway()
    try:
        if payload.image_url:
            result = gateway.send_image(payload.to, payload.text, payload.image_url)
        else:
            result = gateway.send_text(payload.to, payload.text)
    except Exception as exc:  # noqa: BLE001 - surfaced as 502
        raise HTTPException(status_code=502, detail=f"Wechaty gateway error: {exc}") from exc
    record = WhatsAppMessage(
        user_id=user.id,
        phone_number=payload.to,
        message=payload.text,
        status="sent",
        sent_at=datetime.utcnow(),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    log_event(
        db,
        action="whatsapp.send",
        actor_user_id=user.id,
        resource_type="whatsapp",
        resource_id=str(record.id),
        ip_address=request.client.host if request.client else "",
        detail={"to": payload.to, "gateway_id": result.get("id", ""), "integration": EXISTING},
        commit=True,
    )
    _mirror_whatsapp(
        user.id,
        payload.to,
        payload.text,
        result.get("status", "sent"),
        f"whatsapp_message:{record.id}",
        message_id=str(result.get("id", "")),
    )
    return WhatsAppSendResponse(
        ok=True,
        id=str(result.get("id", record.id)),
        to=payload.to,
        status=result.get("status", "sent"),
        provider=result.get("provider", ""),
        integration=EXISTING,
    )


def _send_via_baileys(
    payload: WhatsAppSendRequest, request: Request, user: User, db: Session
) -> WhatsAppSendResponse:
    gateway = BaileysGateway()
    if not gateway.configured:
        raise HTTPException(
            status_code=503, detail="Baileys is not configured (set BAILEYS_API_URL)"
        )
    # Persist the intent BEFORE sending so its id is a stable idempotency key.
    # The sidecar (GCS dedupe store) then refuses a second delivery on retries.
    record = WhatsAppMessage(
        user_id=user.id,
        phone_number=payload.to,
        message=payload.text,
        status="pending",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    try:
        result = gateway.send_text(
            payload.to, payload.text, idempotency_key=f"whatsapp-message-{record.id}"
        )
    except Exception as exc:  # noqa: BLE001 - surfaced as 502
        record.status = "failed"
        db.commit()
        _mirror_whatsapp(
            user.id, payload.to, payload.text, "failed", f"whatsapp_message:{record.id}"
        )
        raise HTTPException(status_code=502, detail=f"Baileys gateway error: {exc}") from exc
    record.status = "sent" if result.get("success", True) else "failed"
    record.sent_at = datetime.utcnow()
    db.commit()
    log_event(
        db,
        action="whatsapp.send",
        actor_user_id=user.id,
        resource_type="whatsapp",
        resource_id=str(record.id),
        ip_address=request.client.host if request.client else "",
        detail={
            "to": payload.to,
            "gateway_id": result.get("messageId", ""),
            "integration": BAILEYS,
        },
        commit=True,
    )
    _mirror_whatsapp(
        user.id,
        payload.to,
        payload.text,
        "sent" if result.get("success", True) else "failed",
        f"whatsapp_message:{record.id}",
        message_id=str(result.get("messageId", "")),
    )
    return WhatsAppSendResponse(
        ok=bool(result.get("success", True)),
        id=str(result.get("messageId") or result.get("id") or record.id),
        to=payload.to,
        status="sent" if result.get("success", True) else "failed",
        provider="baileys",
        integration=BAILEYS,
    )


@router.post("/send", response_model=WhatsAppSendResponse)
def send_message(
    payload: WhatsAppSendRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    selected = (
        normalize_integration(payload.integration)
        if payload.integration
        else get_selected_integration(db, user.id)
    )
    if selected == BAILEYS:
        return _send_via_baileys(payload, request, user, db)
    return _send_via_existing(payload, request, user, db)


@router.get("/baileys/status")
def baileys_status(user: User = Depends(get_current_user)):
    gateway = BaileysGateway()
    try:
        return gateway.status()
    except Exception as exc:  # noqa: BLE001
        return {
            "connected": False,
            "connection": "unavailable",
            "error": str(exc),
            "available": False,
        }


@router.get("/baileys/qr")
def baileys_qr(user: User = Depends(get_current_user)):
    gateway = BaileysGateway()
    try:
        return gateway.qr()
    except Exception as exc:  # noqa: BLE001
        return {"qr": None, "message": str(exc)}


@router.post("/baileys/session/clear")
def baileys_session_clear(
    request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    result = BaileysGateway().session_clear()
    log_event(
        db,
        action="whatsapp.baileys.session_clear",
        actor_user_id=user.id,
        resource_type="whatsapp",
        ip_address=request.client.host if request.client else "",
        detail={"ok": bool(result)},
        commit=True,
    )
    return result


@router.post("/baileys/numbers/check")
def baileys_number_check(payload: dict[str, Any], user: User = Depends(get_current_user)):
    number = str((payload or {}).get("number") or (payload or {}).get("to") or "").strip()
    if not number:
        raise HTTPException(status_code=400, detail="number is required")
    try:
        return BaileysGateway().check_number(number)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/baileys/messages/send")
def baileys_send_message(
    payload: dict[str, Any],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    gateway = BaileysGateway()
    if not gateway.configured:
        raise HTTPException(
            status_code=503, detail="Baileys is not configured (set BAILEYS_API_URL)"
        )
    to = str(payload.get("to") or "")
    text = str(
        payload.get("message")
        or payload.get("text")
        or (payload.get("media") or {}).get("caption")
        or "[media]"
    )
    record = WhatsAppMessage(
        user_id=user.id,
        phone_number=to,
        message=text[:4096],
        status="pending",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    body = dict(payload)
    options = dict(body.get("options") or {})
    options["idempotencyKey"] = f"baileys-message-{record.id}"
    body["options"] = options
    try:
        result = gateway.send_message(body)
    except Exception as exc:  # noqa: BLE001
        record.status = "failed"
        db.commit()
        _mirror_whatsapp(user.id, to, text, "failed", f"whatsapp_message:{record.id}")
        raise HTTPException(status_code=502, detail=f"Baileys gateway error: {exc}") from exc
    record.status = "sent" if result.get("success", True) else "failed"
    record.sent_at = datetime.utcnow()
    db.commit()
    log_event(
        db,
        action="whatsapp.send",
        actor_user_id=user.id,
        resource_type="whatsapp",
        resource_id=str(record.id),
        ip_address=request.client.host if request.client else "",
        detail={"to": to, "integration": BAILEYS, "gateway_id": result.get("messageId", "")},
        commit=True,
    )
    _mirror_whatsapp(
        user.id,
        to,
        text,
        record.status,
        f"whatsapp_message:{record.id}",
        message_id=str(result.get("messageId", "")),
    )
    return result


@router.post("/baileys/messages/bulk")
def baileys_bulk_send(
    payload: dict[str, Any],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    gateway = BaileysGateway()
    if not gateway.configured:
        raise HTTPException(
            status_code=503, detail="Baileys is not configured (set BAILEYS_API_URL)"
        )
    body = dict(payload)
    options = dict(body.get("options") or {})
    if not options.get("idempotencyKey") and not body.get("idempotencyKey"):
        # Deterministic key: an exact retry of the same bulk request maps to the
        # same (persisted) job instead of enqueueing a duplicate campaign.
        digest = hashlib.sha256(
            json.dumps(payload, sort_keys=True, default=str).encode("utf-8")
        ).hexdigest()[:32]
        options["idempotencyKey"] = f"baileys-bulk-{user.id}-{digest}"
        body["options"] = options
    try:
        result = gateway.bulk_send(body)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Baileys gateway error: {exc}") from exc
    log_event(
        db,
        action="whatsapp.baileys.bulk",
        actor_user_id=user.id,
        resource_type="whatsapp",
        resource_id=str(result.get("jobId", "")),
        ip_address=request.client.host if request.client else "",
        detail={"count": len(payload.get("contacts") or []), "jobId": result.get("jobId")},
        commit=True,
    )
    return result


@router.get("/baileys/jobs")
def baileys_jobs(user: User = Depends(get_current_user)):
    try:
        return BaileysGateway().jobs()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/baileys/jobs/{job_id}")
def baileys_job(job_id: str, user: User = Depends(get_current_user)):
    try:
        return BaileysGateway().job(job_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/baileys/jobs/{job_id}/cancel")
def baileys_job_cancel(job_id: str, user: User = Depends(get_current_user)):
    try:
        return BaileysGateway().cancel_job(job_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/webhook")
async def whatsapp_webhook(request: Request, db: Session = Depends(get_db)):
    raw = await request.body()
    signature = request.headers.get("x-wechaty-signature", "")
    if not verify_webhook_signature(raw, signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        inbound = WhatsAppInbound.model_validate_json(raw or b"{}")
    except Exception as exc:  # noqa: BLE001 - malformed payload
        raise HTTPException(status_code=400, detail=f"Invalid webhook payload: {exc}") from exc

    intent = infer_intent(inbound.text)
    matched_user_id = 0
    if inbound.from_id:
        contact = db.query(Contact).filter(Contact.phone == inbound.from_id).first()
        if contact is not None:
            matched_user_id = contact.user_id

    record = WhatsAppMessage(
        user_id=matched_user_id,
        phone_number=inbound.from_id,
        message=inbound.text,
        status="received",
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    log_event(
        db,
        action="whatsapp.inbound",
        actor_user_id=matched_user_id,
        resource_type="whatsapp",
        resource_id=str(record.id),
        detail={"from": inbound.from_id, "intent": intent},
        commit=True,
    )
    return {
        "ok": True,
        "message_id": record.id,
        "matched_user_id": matched_user_id,
        "intent": intent,
    }
