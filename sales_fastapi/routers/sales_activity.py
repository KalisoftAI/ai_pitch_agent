"""Sales-activity endpoints on top of the existing journey_events index.

No new activity table: all writes go through ``sales_activity.record_activity``
and the existing ``/api/journey/event`` path stays intact.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import MarketingCompany, SalesGoal, User
from ..sales_activity import (
    ACTIVITY_TYPES,
    _activity_out,
    activity_timeline,
    invalidate_summary_cache,
    record_activity,
    sales_activity_summary,
)
from ..security import get_current_user

router = APIRouter(prefix="/sales-activity", tags=["sales-activity"])


class ActivityEventIn(BaseModel):
    activity_type: str = Field(default="call", max_length=32)
    contact_id: int = 0
    company_key: str = ""
    event: str = Field(default="", max_length=64)
    channel: str = ""
    outcome: str = Field(default="", max_length=64)
    executive: str = Field(default="", max_length=128)
    value_inr: float = 0.0
    occurred_at: str = ""
    source_ref: str = Field(default="", max_length=128)
    detail: str = ""
    meta: dict = Field(default_factory=dict)
    stage: str = ""
    customer_type: str = "lead"


class FollowUpCompleteIn(BaseModel):
    note: str = ""
    occurred_at: str = ""
    executive: str = ""


class DealStageIn(BaseModel):
    deal_status: str = Field(default="", max_length=16)
    deal_value: float = 0.0
    closing_date: str = Field(default="", max_length=10)
    deal_remarks: str = ""
    funnel_stage: str = ""
    sales_progress: str = ""
    executive: str = ""
    occurred_at: str = ""


class MilestoneIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    contact_id: int = 0
    goal_id: int = 0
    executive: str = ""
    detail: str = ""
    value_inr: float = 0.0
    occurred_at: str = ""


def _company(db: Session, user_id: int, contact_id: int) -> MarketingCompany:
    company = (
        db.query(MarketingCompany)
        .filter(MarketingCompany.user_id == user_id, MarketingCompany.id == contact_id)
        .first()
    )
    if company is None:
        raise HTTPException(status_code=404, detail="Marketing company not found")
    return company


@router.post("/events", status_code=201)
def log_activity(
    payload: ActivityEventIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Log a call, follow-up, deal-stage change or milestone as one activity row."""
    if payload.activity_type not in ACTIVITY_TYPES:
        raise HTTPException(
            status_code=400, detail=f"activity_type must be one of {', '.join(ACTIVITY_TYPES)}"
        )
    if payload.contact_id:
        company = _company(db, user.id, payload.contact_id)
        company_key = payload.company_key or company.company_key
    else:
        company_key = payload.company_key

    row = record_activity(
        db,
        user.id,
        activity_type=payload.activity_type,
        event=payload.event or payload.activity_type,
        contact_id=payload.contact_id,
        company_key=company_key,
        channel=payload.channel or payload.activity_type,
        outcome=payload.outcome,
        executive=payload.executive,
        value_inr=payload.value_inr,
        occurred_at=payload.occurred_at or None,
        source_ref=payload.source_ref,
        detail=payload.detail,
        meta=payload.meta,
        stage=payload.stage,
        customer_type=payload.customer_type,
    )
    db.commit()
    invalidate_summary_cache()
    return _activity_out(row)


@router.get("/timeline")
def timeline(
    contact_id: int = Query(..., ge=1),
    limit: int = Query(default=100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Contact-wise activity history for the existing expandable contact detail."""
    _company(db, user.id, contact_id)
    return {"contact_id": contact_id, "items": activity_timeline(db, user.id, contact_id, limit)}


@router.get("/follow-ups")
def follow_ups(
    status: str = Query(default="all", pattern="^(all|due|overdue|completed|pending)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Unified follow-up list for Contacts, Field Tracker and the dashboard."""
    today = date.today().isoformat()
    rows = db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id).all()
    out = []
    for c in rows:
        fd = (c.follow_up_date or "")[:10]
        completed = bool(c.follow_up_completed_at) and (not fd or c.follow_up_completed_at >= fd)
        if completed:
            state = "completed"
        elif not fd:
            state = "pending"
        elif fd < today:
            state = "overdue"
        elif fd <= today:
            state = "due"
        else:
            state = "pending"
        if status not in ("all", state) and not (status == "due" and state == "overdue"):
            continue
        out.append(
            {
                "contact_id": c.id,
                "company": c.company,
                "contact_name": c.contact_name or "",
                "phone": c.phone or "",
                "email": c.email or "",
                "next_action": c.next_action or "",
                "follow_up_date": fd,
                "follow_up_completed_at": c.follow_up_completed_at or "",
                "status": state,
                "sales_progress": c.sales_progress or "",
                "funnel_stage": c.funnel_stage or "",
            }
        )
    return {"status": status, "today": today, "items": out, "total": len(out)}


@router.post("/follow-ups/{contact_id}/complete")
def complete_follow_up(
    contact_id: int,
    payload: FollowUpCompleteIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    company = _company(db, user.id, contact_id)
    when = payload.occurred_at[:10] if payload.occurred_at else date.today().isoformat()
    company.follow_up_completed_at = when
    record_activity(
        db,
        user.id,
        activity_type="follow_up",
        event="follow_up_completed",
        contact_id=contact_id,
        company_key=company.company_key,
        channel="follow_up",
        outcome="completed",
        executive=payload.executive,
        occurred_at=when,
        source_ref=f"follow_up_complete:{contact_id}:{when}",
        detail=payload.note or company.next_action or "Follow-up completed",
        stage="evaluation",
    )
    db.commit()
    invalidate_summary_cache()
    return {"ok": True, "contact_id": contact_id, "follow_up_completed_at": when}


@router.post("/deals/{contact_id}/stage")
def deal_stage(
    contact_id: int,
    payload: DealStageIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update deal status/value/closing date and log the stage transition."""
    company = _company(db, user.id, contact_id)
    deal_status = (payload.deal_status or "").strip().lower()
    if deal_status and deal_status not in ("won", "lost", "open"):
        raise HTTPException(status_code=400, detail="deal_status must be won, lost or open")
    if deal_status:
        company.deal_status = deal_status
        company.sales_progress = (
            deal_status if deal_status in ("won", "lost") else company.sales_progress
        )
    if payload.deal_value is not None and payload.deal_value >= 0:
        company.deal_value = float(payload.deal_value)
    if payload.closing_date:
        company.closing_date = payload.closing_date[:10]
    if payload.deal_remarks:
        company.deal_remarks = payload.deal_remarks
    if payload.funnel_stage:
        company.funnel_stage = payload.funnel_stage[:32]
    if payload.sales_progress:
        company.sales_progress = payload.sales_progress[:48]

    when = payload.occurred_at or (payload.closing_date or "")
    detail = (
        payload.deal_remarks
        or f"Deal {deal_status or company.sales_progress} for {company.company}"
    )
    record_activity(
        db,
        user.id,
        activity_type="deal",
        event="deal_stage_change",
        contact_id=contact_id,
        company_key=company.company_key,
        channel="deal",
        outcome=deal_status or company.sales_progress,
        executive=payload.executive,
        value_inr=company.deal_value,
        occurred_at=when or None,
        source_ref=f"deal_stage:{contact_id}:{deal_status or company.sales_progress}:{when or date.today().isoformat()}",
        detail=detail,
        stage="purchase",
    )
    db.commit()
    invalidate_summary_cache()
    return {
        "ok": True,
        "contact_id": contact_id,
        "deal_status": company.deal_status,
        "deal_value": company.deal_value,
        "closing_date": company.closing_date,
        "sales_progress": company.sales_progress,
        "funnel_stage": company.funnel_stage,
    }


@router.post("/milestones", status_code=201)
def milestone(
    payload: MilestoneIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a milestone achievement and optionally advance a SalesGoal."""
    company_key = ""
    if payload.contact_id:
        company_key = _company(db, user.id, payload.contact_id).company_key
    row = record_activity(
        db,
        user.id,
        activity_type="milestone",
        event="milestone_achieved",
        contact_id=payload.contact_id,
        company_key=company_key,
        channel="milestone",
        outcome="achieved",
        executive=payload.executive,
        value_inr=payload.value_inr,
        occurred_at=payload.occurred_at or None,
        source_ref=f"milestone:{payload.goal_id}:{payload.contact_id}:{payload.title[:60]}",
        detail=payload.detail or payload.title,
        stage="retention",
        meta={"goal_id": payload.goal_id, "title": payload.title},
    )
    if payload.goal_id:
        goal = (
            db.query(SalesGoal)
            .filter(SalesGoal.user_id == user.id, SalesGoal.id == payload.goal_id)
            .first()
        )
        if goal is not None:
            goal.current_value = float(goal.current_value or 0) + (payload.value_inr or 1)
            if float(goal.target_value or 0) > 0 and goal.current_value >= goal.target_value:
                goal.status = "achieved"
    db.commit()
    invalidate_summary_cache()
    return _activity_out(row)


@router.get("/summary")
def summary(
    days: int = Query(default=30, ge=1, le=365),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Cached, single-call aggregation of real activity data."""
    return sales_activity_summary(db, user.id, days)
