"""Template-driven WhatsApp dispatch (guided send workflow).

Reuses the existing pieces of the outreach architecture instead of adding a
new template system or database schema:

* ``MessageTemplate`` / ``GET /api/templates`` supply the message content.
* ``Campaign`` + ``CampaignMessage`` persist sending status per recipient.
* ``BaileysGateway`` / ``WechatyGateway`` perform the actual send (the same
  gateways used by ``/api/whatsapp/send`` and outreach campaigns).
* ``outreach_context`` + ``render_resolved`` apply the existing dynamic
  variable replacement logic.
* ``log_event`` records the send/retry in the governance audit log.

Duplicate protection: each message gets a stable idempotency key
``template-dispatch-<campaign>-<message>`` (honoured by the Baileys sidecar's
persistent dedupe store), and retries only touch rows whose status is not
``sent``.
"""

from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..contact_validation import normalize_phone
from ..database import get_db
from ..governance.audit import log_event
from ..models import Campaign, CampaignMessage, User
from ..outreach_context import outreach_context
from ..security import get_current_user
from ..templating import render_resolved
from ..wechaty import WechatyGateway
from ..whatsapp_integration import (
    BAILEYS,
    BaileysGateway,
    get_selected_integration,
    normalize_integration,
)

router = APIRouter(prefix="/whatsapp/template-dispatch", tags=["whatsapp"])

CAMPAIGN_PREFIX = "Template: "
VALID_PHONE_MIN = 11  # full international format, incl. country code
VALID_PHONE_MAX = 15


class TemplateDispatchRecipient(BaseModel):
    contact_id: int | None = None
    name: str = Field(default="", max_length=255)
    company: str = Field(default="", max_length=255)
    phone: str = Field(..., min_length=1, max_length=64)
    email: str = Field(default="", max_length=320)
    category: str = Field(default="", max_length=128)


class TemplateDispatchIn(BaseModel):
    template_id: int | None = None
    template_name: str = Field(default="", max_length=160)
    message: str = Field(..., min_length=1, max_length=20_000)
    recipients: list[TemplateDispatchRecipient] = Field(default_factory=list)
    integration: str = Field(default="", max_length=32)


def _normalized_recipients(rows: list[TemplateDispatchRecipient]) -> list[dict[str, Any]]:
    """Validate country-coded numbers and de-duplicate by normalized phone."""
    if not rows:
        raise HTTPException(status_code=400, detail="Select at least one recipient")
    invalid: list[str] = []
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for row in rows:
        digits = normalize_phone(row.phone)
        display = str(row.phone or "").strip()
        if not VALID_PHONE_MIN <= len(digits) <= VALID_PHONE_MAX or digits.startswith("0"):
            invalid.append(display or "(empty)")
            continue
        if digits in seen:
            continue
        seen.add(digits)
        out.append(
            {
                "contact_id": row.contact_id,
                "name": (row.name or "").strip(),
                "company": (row.company or "").strip(),
                "phone": digits,
                "email": (row.email or "").strip(),
                "category": (row.category or "").strip(),
            }
        )
    if invalid:
        raise HTTPException(
            status_code=400,
            detail=(
                "Invalid WhatsApp number(s), expected 11-15 digits including country code "
                f"(e.g. 919876543210): {', '.join(invalid[:8])}"
            ),
        )
    if not out:
        raise HTTPException(status_code=400, detail="No valid recipients to send to")
    return out


def _active_integration(value: str, db: Session, user: User) -> str:
    try:
        return normalize_integration(value) if value else get_selected_integration(db, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _require_connection(selected: str) -> BaileysGateway | WechatyGateway:
    if selected == BAILEYS:
        gateway = BaileysGateway()
        health = gateway.health()
        if not health.get("available") or not health.get("connected"):
            raise HTTPException(
                status_code=503,
                detail=(
                    "WhatsApp Web (Baileys) is not connected. Open WhatsApp Automation, "
                    "click Connect WhatsApp, scan the QR code, then retry sending."
                ),
            )
        return gateway
    if not settings.WHATSAPP_ENABLED:
        raise HTTPException(
            status_code=503, detail="Existing WhatsApp integration is disabled in this environment"
        )
    gateway = WechatyGateway()
    if not gateway.health().get("available"):
        raise HTTPException(status_code=503, detail="Existing WhatsApp gateway is offline")
    return gateway


def _render(message: str, recipient: dict[str, Any], db: Session) -> str:
    """Apply the existing per-contact variable replacement (never leaks {{...}})."""
    contact = SimpleNamespace(
        name=recipient.get("name") or "",
        contact_name=recipient.get("name") or "",
        company=recipient.get("company") or "",
        phone=recipient.get("phone") or "",
        email=recipient.get("email") or "",
        category=recipient.get("category") or "",
        intent=recipient.get("category") or "",
        requirements="",
        designation="",
        domain="",
    )
    context = outreach_context(
        db,
        contact,
        company=recipient.get("company") or "",
        category=recipient.get("category") or "",
    )
    return render_resolved(message, context)


def _send(
    gateway: BaileysGateway | WechatyGateway,
    selected: str,
    phone: str,
    text: str,
    message_id: int,
    campaign_id: int,
) -> dict[str, Any]:
    key = f"template-dispatch-{campaign_id}-{message_id}"
    if selected == BAILEYS:
        return gateway.send_text(phone, text, idempotency_key=key)
    return gateway.send_text(phone, text)


def _dispatch_row(
    row: CampaignMessage,
    gateway: BaileysGateway | WechatyGateway,
    selected: str,
    db: Session,
) -> None:
    try:
        result = _send(
            gateway, selected, row.to_address, row.rendered_body, row.id, row.campaign_id
        )
        row.status = "sent" if result.get("success", True) else "failed"
        row.provider_id = str(result.get("messageId") or result.get("id") or "")[:128]
        row.sent_at = datetime.utcnow()
        row.error = "" if row.status == "sent" else str(result.get("error") or "Send failed")[:512]
    except Exception as exc:  # noqa: BLE001 - one recipient must not abort the batch
        row.status = "failed"
        row.error = f"{type(exc).__name__}: {exc}"[:512]
    db.commit()


def _refresh_counters(campaign: Campaign, db: Session) -> None:
    messages = db.query(CampaignMessage).filter(CampaignMessage.campaign_id == campaign.id).all()
    campaign.sent_count = sum(1 for row in messages if row.status == "sent")
    campaign.failed_count = sum(1 for row in messages if row.status == "failed")
    campaign.status = "sent"
    db.commit()


def _result(campaign: Campaign, db: Session) -> dict[str, Any]:
    rows = (
        db.query(CampaignMessage)
        .filter(CampaignMessage.campaign_id == campaign.id)
        .order_by(CampaignMessage.id.asc())
        .all()
    )
    sent = sum(1 for row in rows if row.status == "sent")
    failed = sum(1 for row in rows if row.status == "failed")
    return {
        "campaign_id": campaign.id,
        "template_name": campaign.name.removeprefix(CAMPAIGN_PREFIX),
        "total": len(rows),
        "sent": sent,
        "failed": failed,
        "pending": len(rows) - sent - failed,
        "integration": campaign.ai_model,
        "results": [
            {
                "id": row.id,
                "contact_name": row.contact_name,
                "phone": row.to_address,
                "status": row.status,
                "error": row.error or "",
                "provider_id": row.provider_id or "",
                "sent_at": str(row.sent_at or ""),
            }
            for row in rows
        ],
    }


def _mirror_results(user_id: int, campaign_id: int, result: dict[str, Any]) -> None:
    """Mirror REAL recipient statuses onto the shared activity index."""
    from ..sales_activity import track_activity_safe

    for item in result.get("results", []):
        import re as _re

        phone = str(item.get("phone") or "")
        digits = _re.sub(r"\D", "", phone)[-10:]
        track_activity_safe(
            user_id=user_id,
            activity_type="whatsapp",
            event="campaign_message",
            channel="whatsapp",
            outcome=str(item.get("status") or "pending"),
            detail=str(item.get("error") or "")[:500],
            source_ref=f"campaign_message:{item.get('id')}",
            meta={
                "phone": phone,
                "phone_key": digits,
                "campaign_id": campaign_id,
                "message_id": str(item.get("provider_id") or ""),
                "contact_name": item.get("contact_name") or "",
            },
            stage="interest",
        )


def _owned_campaign(campaign_id: int, user: User, db: Session) -> Campaign:
    campaign = db.get(Campaign, campaign_id)
    if (
        campaign is None
        or campaign.user_id != user.id
        or not campaign.name.startswith(CAMPAIGN_PREFIX)
    ):
        raise HTTPException(status_code=404, detail="Template dispatch batch not found")
    return campaign


@router.post("")
def dispatch_template(
    payload: TemplateDispatchIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a WhatsApp dispatch batch and send it (explicit UI confirmation required)."""
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Message content is required")
    recipients = _normalized_recipients(payload.recipients)
    selected = _active_integration(payload.integration, db, user)
    gateway = _require_connection(selected)

    campaign = Campaign(
        user_id=user.id,
        name=f"{CAMPAIGN_PREFIX}{(payload.template_name or 'Custom message').strip()}"[:160],
        channel="whatsapp",
        strategy="cold_outreach",
        ai_model=selected,
        template_id=payload.template_id or 0,
        status="sending",
        total=len(recipients),
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)

    for item in recipients:
        db.add(
            CampaignMessage(
                campaign_id=campaign.id,
                user_id=user.id,
                contact_id=item["contact_id"] or 0,
                contact_name=item["name"] or item["company"] or item["phone"],
                to_address=item["phone"],
                rendered_body=_render(payload.message, item, db),
                status="approved",
            )
        )
    db.commit()

    rows = (
        db.query(CampaignMessage)
        .filter(CampaignMessage.campaign_id == campaign.id, CampaignMessage.status != "sent")
        .order_by(CampaignMessage.id.asc())
        .all()
    )
    for row in rows:
        _dispatch_row(row, gateway, selected, db)
    _refresh_counters(campaign, db)

    result = _result(campaign, db)
    log_event(
        db,
        action="whatsapp.template_dispatch",
        actor_user_id=user.id,
        resource_type="campaign",
        resource_id=str(campaign.id),
        detail={
            "template_id": payload.template_id or 0,
            "integration": selected,
            "total": result["total"],
            "sent": result["sent"],
            "failed": result["failed"],
        },
        commit=True,
    )
    _mirror_results(user.id, campaign.id, result)
    return result


@router.get("/{campaign_id}")
def dispatch_status(
    campaign_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Recipient-wise sending status for the results screen."""
    return _result(_owned_campaign(campaign_id, user, db), db)


@router.post("/{campaign_id}/retry")
def retry_dispatch(
    campaign_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retry failed/pending recipients only; already-sent rows are never re-sent."""
    campaign = _owned_campaign(campaign_id, user, db)
    selected = campaign.ai_model if campaign.ai_model in {"baileys", "existing"} else BAILEYS
    rows = (
        db.query(CampaignMessage)
        .filter(
            CampaignMessage.campaign_id == campaign.id,
            CampaignMessage.status != "sent",
        )
        .order_by(CampaignMessage.id.asc())
        .all()
    )
    if not rows:
        return _result(campaign, db)
    gateway = _require_connection(selected)
    for row in rows:
        row.status = "approved"
        db.commit()
        _dispatch_row(row, gateway, selected, db)
    _refresh_counters(campaign, db)
    result = _result(campaign, db)
    log_event(
        db,
        action="whatsapp.template_dispatch.retry",
        actor_user_id=user.id,
        resource_type="campaign",
        resource_id=str(campaign.id),
        detail={"retried": len(rows), "sent": result["sent"], "failed": result["failed"]},
        commit=True,
    )
    _mirror_results(user.id, campaign.id, result)
    return result
