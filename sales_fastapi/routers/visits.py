"""Company visit history with GCS photo/video attachments and field activity."""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import CompanyVisit, Contact, SalesGoal, TeamMessage, User, VoiceTranscript
from ..security import get_current_user, is_admin_user
from ..services import GCSStorage

router = APIRouter(prefix="/visits", tags=["visits"])
MAX_MEDIA_BYTES = 100 * 1024 * 1024


class VisitIn(BaseModel):
    company: str = Field(..., min_length=2, max_length=255)
    contact_id: int = 0
    contact_name: str = Field(default="", max_length=255)
    contact_phone: str = Field(default="", max_length=64)
    visit_date: str = Field(default="", max_length=10)
    visit_type: str = Field(default="in_person", max_length=32)
    sales_person: str = Field(default="", max_length=255)
    purpose: str = Field(default="", max_length=512)
    notes: str = Field(default="", max_length=20_000)
    meet_person: str = Field(default="", max_length=255)
    meet_home_location: str = Field(default="", max_length=255)
    previous_discussion: str = Field(default="", max_length=20_000)
    mail_chat_details: str = Field(default="", max_length=20_000)
    map_location: str = Field(default="", max_length=512)
    outcome: str = Field(default="", max_length=64)
    next_action: str = Field(default="", max_length=5_000)
    follow_up_date: str = Field(default="", max_length=10)
    status: str = Field(default="completed", max_length=32)


class VisitUpdate(BaseModel):
    company: str | None = Field(default=None, max_length=255)
    contact_id: int | None = None
    contact_name: str | None = Field(default=None, max_length=255)
    contact_phone: str | None = Field(default=None, max_length=64)
    visit_date: str | None = Field(default=None, max_length=10)
    visit_type: str | None = Field(default=None, max_length=32)
    sales_person: str | None = Field(default=None, max_length=255)
    purpose: str | None = Field(default=None, max_length=512)
    notes: str | None = Field(default=None, max_length=20_000)
    meet_person: str | None = Field(default=None, max_length=255)
    meet_home_location: str | None = Field(default=None, max_length=255)
    previous_discussion: str | None = Field(default=None, max_length=20_000)
    mail_chat_details: str | None = Field(default=None, max_length=20_000)
    map_location: str | None = Field(default=None, max_length=512)
    outcome: str | None = Field(default=None, max_length=64)
    next_action: str | None = Field(default=None, max_length=5_000)
    follow_up_date: str | None = Field(default=None, max_length=10)
    status: str | None = Field(default=None, max_length=32)


class SalesGoalIn(BaseModel):
    sales_person: str = Field(..., min_length=2, max_length=255)
    title: str = Field(..., min_length=2, max_length=255)
    metric_type: str = Field(
        default="visits", max_length=64
    )  # visits, leads, trials, tonnage_kg, revenue_inr
    target_value: float = Field(..., gt=0)
    current_value: float = Field(default=0.0, ge=0)
    unit: str = Field(default="", max_length=32)
    period: str = Field(default="monthly", max_length=32)
    start_date: str = Field(default="", max_length=10)
    end_date: str = Field(default="", max_length=10)
    status: str = Field(default="in_progress", max_length=32)
    notes: str = Field(default="", max_length=5000)


class SalesGoalUpdate(BaseModel):
    sales_person: str | None = Field(default=None, max_length=255)
    title: str | None = Field(default=None, max_length=255)
    metric_type: str | None = Field(default=None, max_length=64)
    target_value: float | None = Field(default=None, gt=0)
    current_value: float | None = Field(default=None, ge=0)
    unit: str | None = Field(default=None, max_length=32)
    period: str | None = Field(default=None, max_length=32)
    start_date: str | None = Field(default=None, max_length=10)
    end_date: str | None = Field(default=None, max_length=10)
    status: str | None = Field(default=None, max_length=32)
    notes: str | None = Field(default=None, max_length=5000)


class StorySynthesisIn(BaseModel):
    sales_person: str = Field(default="", max_length=255)
    company: str = Field(default="", max_length=255)
    raw_notes: str = Field(..., min_length=3, max_length=20000)
    model: str = Field(default="gemini-2.5-flash-lite", max_length=64)


def _goal_out(goal: SalesGoal) -> dict:
    pct = round((goal.current_value / goal.target_value * 100), 1) if goal.target_value > 0 else 0.0
    return {
        "id": goal.id,
        "user_id": goal.user_id,
        "sales_person": goal.sales_person,
        "title": goal.title,
        "metric_type": goal.metric_type,
        "target_value": goal.target_value,
        "current_value": goal.current_value,
        "unit": goal.unit,
        "period": goal.period,
        "progress_pct": min(pct, 100.0),
        "start_date": goal.start_date,
        "end_date": goal.end_date,
        "status": goal.status,
        "notes": goal.notes,
        "created_at": str(goal.created_at),
        "updated_at": str(goal.updated_at),
    }


def _out(visit: CompanyVisit) -> dict:
    return {
        "id": visit.id,
        "user_id": visit.user_id,
        "contact_id": visit.contact_id,
        "company": visit.company,
        "contact_name": visit.contact_name,
        "contact_phone": visit.contact_phone,
        "visit_date": visit.visit_date,
        "visit_type": visit.visit_type,
        "sales_person": visit.sales_person,
        "purpose": visit.purpose,
        "notes": visit.notes,
        "meet_person": visit.meet_person,
        "meet_home_location": visit.meet_home_location,
        "previous_discussion": visit.previous_discussion,
        "mail_chat_details": visit.mail_chat_details,
        "map_location": visit.map_location,
        "outcome": visit.outcome,
        "next_action": visit.next_action,
        "follow_up_date": visit.follow_up_date,
        "status": visit.status,
        "media": visit.media or [],
        "created_at": str(visit.created_at),
        "updated_at": str(visit.updated_at),
    }


def _owned(db: Session, visit_id: int, user: User) -> CompanyVisit:
    visit = db.get(CompanyVisit, visit_id)
    if visit is None or (visit.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Visit not found")
    return visit


@router.get("/stats")
def visit_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    base = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id)
    by_outcome = {
        outcome or "unspecified": int(count)
        for outcome, count in base.with_entities(CompanyVisit.outcome, func.count(CompanyVisit.id))
        .group_by(CompanyVisit.outcome)
        .all()
    }
    by_type = {
        kind: int(count)
        for kind, count in base.with_entities(CompanyVisit.visit_type, func.count(CompanyVisit.id))
        .group_by(CompanyVisit.visit_type)
        .all()
    }
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return {
        "visits": base.count(),
        "companies": base.with_entities(func.count(func.distinct(CompanyVisit.company))).scalar()
        or 0,
        "media": sum(len(v.media or []) for v in base.all()),
        "by_outcome": by_outcome,
        "by_type": by_type,
        "this_month": base.filter(CompanyVisit.visit_date.like(f"{today[:7]}%")).count(),
        "pending_followups": base.filter(
            CompanyVisit.follow_up_date >= today, CompanyVisit.status != "closed"
        ).count(),
    }


@router.get("/activity")
def field_activity(
    days: int = Query(default=30, ge=1, le=365),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc).date().toordinal() - days + 1
    visits = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id).all()
    recent = []
    for visit in visits:
        try:
            if datetime.fromisoformat(visit.visit_date).date().toordinal() < since:
                continue
        except ValueError:
            pass
        recent.append(visit)
    by_day: dict[str, int] = {}
    by_person: dict[str, int] = {}
    for visit in recent:
        by_day[visit.visit_date or "unknown"] = by_day.get(visit.visit_date or "unknown", 0) + 1
        by_person[visit.sales_person or "unassigned"] = (
            by_person.get(visit.sales_person or "unassigned", 0) + 1
        )
    voice = db.query(VoiceTranscript).filter(VoiceTranscript.user_id == user.id).count()
    messages = db.query(TeamMessage).filter(TeamMessage.user_id == user.id).count()
    approved = (
        db.query(TeamMessage)
        .filter(TeamMessage.user_id == user.id, TeamMessage.status.in_(("approved", "sent")))
        .count()
    )
    return {
        "days": days,
        "visits": len(recent),
        "voice_transcripts": voice,
        "messages": messages,
        "approved_updates": approved,
        "by_day": [{"date": day, "visits": count} for day, count in sorted(by_day.items())],
        "by_sales_person": [
            {"name": name, "visits": count}
            for name, count in sorted(by_person.items(), key=lambda item: -item[1])
        ],
    }


@router.get("")
def list_visits(
    company: str = "",
    outcome: str = "",
    status: str = "",
    limit: int = Query(default=100, ge=1, le=500),
    all_users: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(CompanyVisit)
    if not (all_users and is_admin_user(user)):
        query = query.filter(CompanyVisit.user_id == user.id)
    if company:
        query = query.filter(CompanyVisit.company.ilike(f"%{company}%"))
    if outcome:
        query = query.filter(CompanyVisit.outcome == outcome)
    if status:
        query = query.filter(CompanyVisit.status == status)
    rows = query.order_by(CompanyVisit.visit_date.desc(), CompanyVisit.id.desc()).limit(limit).all()
    return [_out(visit) for visit in rows]


# Field-executive samples exported from the Kalika Sales Tracker app
# (Vikas Kumbharkar / Chandrakant Gadekar). Synced on demand from the Company history tab.
SAMPLE_VISITS: list[dict] = [
    {
        "company": "Kflex",
        "sales_person": "Vikas Kumbharkar",
        "meet_person": "Promod sir (Purchase & Stores)",
        "visit_date": "2026-10-28",
        "visit_type": "meeting",
        "purpose": "Final rate of product & bulk supply terms",
        "outcome": "Lead generated - Rate approved",
        "contact_phone": "8390545023",
        "follow_up_date": "2026-11-05",
        "meet_home_location": "MIDC Supa Industrial Area, Ahmednagar",
        "map_location": "https://maps.google.com/?q=MIDC+Supa+Ahmednagar",
        "previous_discussion": "Rate finalization and vendor code process",
        "notes": "Met Promod sir regarding Kflex annual contract. Finalized competitive pricing for 23 micron manual & machine stretch rolls. Vendor code submission in progress. Trial batch of 500 kg scheduled.",
        "mail_chat_details": "Kalika Sales Tracker export",
    },
    {
        "company": "Jabil India",
        "sales_person": "Chandrakant Gadekar",
        "meet_person": "Pravin Shinde (Strategic Sourcing)",
        "visit_date": "2026-10-29",
        "visit_type": "meeting",
        "purpose": "High-performance machine stretch film qualification",
        "outcome": "Positive response - RFQ to be sent",
        "contact_phone": "9156031472",
        "follow_up_date": "2026-11-04",
        "meet_home_location": "IndoSpace Industrial Park Ranjangaon, Shirur, Pune, Maharashtra",
        "map_location": "https://maps.google.com/?q=IndoSpace+Industrial+Park+Ranjangaon",
        "previous_discussion": "Stretch film requirement; vendor code process info shared",
        "notes": "Strategic meeting at IndoSpace Ranjangaon. New joining in purchase team. Shared Kalika 300% elongation test certificate. Vendor registration documentation submitted. Plant audit scheduled for next month.",
        "mail_chat_details": "Kalika Sales Tracker export",
    },
    {
        "company": "Ranjangaon MIDC Hub",
        "sales_person": "Chandrakant Gadekar",
        "meet_person": "Supply Chain Managers",
        "visit_date": "2026-10-27",
        "visit_type": "activity",
        "purpose": "Industrial cluster visits & RFQ follow-ups",
        "outcome": "3 site visits, 2 quotation requests",
        "contact_phone": "9822019844",
        "follow_up_date": "2026-11-02",
        "meet_home_location": "Ranjangaon MIDC Zone, Pune",
        "notes": "Covered 3 tier-1 automotive suppliers in Ranjangaon MIDC. Demonstrated puncture resistance of virgin grade stretch film vs recycled local films. High interest in 29-micron heavy-duty film.",
        "mail_chat_details": "Kalika Sales Tracker export",
    },
    {
        "company": "Mahindra Accelo",
        "sales_person": "Vikas Kumbharkar",
        "meet_person": "Sachin Kulkarni (Packaging Head)",
        "visit_date": "2026-10-25",
        "visit_type": "meeting",
        "purpose": "Steel coil protective wrapping trial",
        "outcome": "Sample roll trial approved",
        "contact_phone": "9422081192",
        "follow_up_date": "2026-11-08",
        "meet_home_location": "Supa Parner MIDC, Ahmednagar",
        "notes": "Delivered 2 sample rolls of 51-micron heavy-gauge film for steel coil weather-proofing trials. Tested on orbital wrapping machine with zero tearing. Expected requirement: 4-6 Tons/month.",
        "mail_chat_details": "Kalika Sales Tracker export",
    },
]


@router.post("/samples")
def sync_sample_visits(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    created = 0
    existing = 0
    for sample in SAMPLE_VISITS:
        found = (
            db.query(CompanyVisit)
            .filter(
                CompanyVisit.user_id == user.id,
                CompanyVisit.company == sample["company"],
                CompanyVisit.visit_date == sample["visit_date"],
                CompanyVisit.sales_person == sample.get("sales_person", ""),
            )
            .first()
        )
        if found:
            existing += 1
            continue
        db.add(CompanyVisit(user_id=user.id, **sample))
        created += 1
    db.commit()
    return {"ok": True, "created": created, "existing": existing, "total": len(SAMPLE_VISITS)}


@router.post("", status_code=201)
def create_visit(
    payload: VisitIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    data = payload.model_dump()
    data["visit_date"] = payload.visit_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if payload.contact_id:
        contact = (
            db.query(Contact)
            .filter(Contact.id == payload.contact_id, Contact.user_id == user.id)
            .first()
        )
        if contact is None:
            raise HTTPException(status_code=404, detail="Contact not found")
        data["company"] = data["company"] or contact.company
        data["contact_name"] = data["contact_name"] or contact.name
        data["contact_phone"] = data["contact_phone"] or contact.phone
    data["sales_person"] = payload.sales_person or user.name or user.email
    visit = CompanyVisit(user_id=user.id, **data)
    db.add(visit)
    db.commit()
    db.refresh(visit)
    return _out(visit)


# ---------------------------------------------------------------------------
# Performance Goals (Field & Sales Tracker)
# ---------------------------------------------------------------------------


DEFAULT_EXECUTIVE_GOALS = [
    {
        "sales_person": "Vikas Kumbharkar",
        "title": "Monthly Client Field Visits (MIDC Supa/Ahmednagar)",
        "metric_type": "visits",
        "target_value": 40.0,
        "current_value": 28.0,
        "unit": "visits",
        "period": "monthly",
        "status": "in_progress",
        "notes": "Target 40 high-potential packaging plants in Supa, Parner, and Ahmednagar MIDC.",
    },
    {
        "sales_person": "Vikas Kumbharkar",
        "title": "Stretch Film Volume Booking (23-51 micron)",
        "metric_type": "tonnage_kg",
        "target_value": 15.0,
        "current_value": 11.2,
        "unit": "Tons",
        "period": "monthly",
        "status": "in_progress",
        "notes": "Focus on high-gauge manual and machine rolls for engineering & auto ancillaries.",
    },
    {
        "sales_person": "Chandrakant Gadekar",
        "title": "MNC & Tier-1 Hub Visits (IndoSpace Ranjangaon/Shirur)",
        "metric_type": "visits",
        "target_value": 45.0,
        "current_value": 34.0,
        "unit": "visits",
        "period": "monthly",
        "status": "in_progress",
        "notes": "Focus on IndoSpace Industrial Park, Ranjangaon MIDC electronics & auto clusters.",
    },
    {
        "sales_person": "Chandrakant Gadekar",
        "title": "Machine Grade Stretch Film Orders",
        "metric_type": "tonnage_kg",
        "target_value": 18.0,
        "current_value": 14.5,
        "unit": "Tons",
        "period": "monthly",
        "status": "in_progress",
        "notes": "Focus on 300% pre-stretch machine rolls for high-speed automated pallet wrappers.",
    },
    {
        "sales_person": "Chandrakant Gadekar",
        "title": "New Vendor Code Approvals (MNC Suppliers)",
        "metric_type": "leads",
        "target_value": 10.0,
        "current_value": 7.0,
        "unit": "codes",
        "period": "monthly",
        "status": "in_progress",
        "notes": "Complete vendor registration audits for Jabil, Tata AutoComp, and Whirlpool vendors.",
    },
]


@router.get("/goals")
def list_goals(
    sales_person: str = "",
    period: str = "",
    status: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List performance goals for sales executives."""
    query = db.query(SalesGoal).filter(SalesGoal.user_id == user.id)
    if sales_person:
        query = query.filter(SalesGoal.sales_person.ilike(f"%{sales_person}%"))
    if period:
        query = query.filter(SalesGoal.period == period)
    if status:
        query = query.filter(SalesGoal.status == status)
    goals = query.order_by(SalesGoal.created_at.desc(), SalesGoal.id.desc()).all()
    return [_goal_out(g) for g in goals]


@router.post("/goals", status_code=201)
def create_goal(
    payload: SalesGoalIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new performance goal."""
    data = payload.model_dump()
    goal = SalesGoal(user_id=user.id, **data)
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return _goal_out(goal)


@router.post("/goals/seed-defaults")
def seed_default_goals(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seed default goals for Vikas Kumbharkar and Chandrakant Gadekar if empty."""
    created = 0
    existing = 0
    for sample in DEFAULT_EXECUTIVE_GOALS:
        found = (
            db.query(SalesGoal)
            .filter(
                SalesGoal.user_id == user.id,
                SalesGoal.sales_person == sample["sales_person"],
                SalesGoal.title == sample["title"],
            )
            .first()
        )
        if found:
            existing += 1
            continue
        db.add(SalesGoal(user_id=user.id, **sample))
        created += 1
    db.commit()
    return {
        "ok": True,
        "created": created,
        "existing": existing,
        "total": len(DEFAULT_EXECUTIVE_GOALS),
    }


@router.post("/goals/{goal_id}/refresh")
def refresh_goal(
    goal_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Recompute a goal's current value from real activity records."""
    from ..sales_activity import goal_progress_from_activity, invalidate_summary_cache

    goal = db.get(SalesGoal, goal_id)
    if goal is None or (goal.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Goal not found")
    goal.current_value = goal_progress_from_activity(db, user.id, goal)
    target = float(goal.target_value or 0)
    if target > 0 and goal.current_value >= target:
        goal.status = "achieved"
    goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(goal)
    invalidate_summary_cache()
    return _goal_out(goal)


@router.post("/goals/refresh-all")
def refresh_all_goals(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Refresh every goal of this user from real activity records."""
    from ..sales_activity import goal_progress_from_activity, invalidate_summary_cache

    goals = db.query(SalesGoal).filter(SalesGoal.user_id == user.id).all()
    for goal in goals:
        goal.current_value = goal_progress_from_activity(db, user.id, goal)
        target = float(goal.target_value or 0)
        if target > 0 and goal.current_value >= target:
            goal.status = "achieved"
        goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    invalidate_summary_cache()
    return {"ok": True, "refreshed": len(goals)}


@router.get("/goals/{goal_id}")
def get_goal(
    goal_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = db.get(SalesGoal, goal_id)
    if goal is None or (goal.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Goal not found")
    return _goal_out(goal)


@router.patch("/goals/{goal_id}")
def update_goal(
    goal_id: int,
    payload: SalesGoalUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = db.get(SalesGoal, goal_id)
    if goal is None or (goal.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Goal not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(goal, field, value)
    goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(goal)
    return _goal_out(goal)


@router.delete("/goals/{goal_id}", status_code=204)
def delete_goal(
    goal_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = db.get(SalesGoal, goal_id)
    if goal is None or (goal.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Goal not found")
    db.delete(goal)
    db.commit()


# ---------------------------------------------------------------------------
# Executive Stories & Flash-Lite Story Synthesizer
# ---------------------------------------------------------------------------


def _synthesize_offline_story(sales_person: str, company: str, raw_notes: str) -> dict:
    """Cost-effective zero-LLM deterministic extraction for instant response ($0.00)."""
    text = raw_notes.strip()
    urgency = "medium"
    if any(
        k in text.lower()
        for k in ["urgent", "today", "immediately", "final rate", "approved", "rfq"]
    ):
        urgency = "high"
    elif any(
        k in text.lower() for k in ["next month", "later", "not interested", "budget constraint"]
    ):
        urgency = "low"

    rate_match = re.search(r"(?:rate|price|rs\.?|inr)\s*[:=]?\s*([0-9.,]+)", text, re.IGNORECASE)
    tonnage_match = re.search(r"([0-9.,]+)\s*(?:ton|tons|kg|mtr|rolls)", text, re.IGNORECASE)

    key_points = []
    if rate_match:
        key_points.append(f"Commercial pricing discussed: {rate_match.group(0)}")
    if tonnage_match:
        key_points.append(f"Volume requirement indicated: {tonnage_match.group(0)}")
    if "vendor code" in text.lower():
        key_points.append("Vendor registration & qualification in active progress")
    if "sample" in text.lower() or "trial" in text.lower():
        key_points.append("Sample roll / test batch demonstration conducted")

    if not key_points:
        key_points = [
            f"Field interaction conducted with client leadership at {company or 'site'}",
            "Requirements captured for Kalika stretch packaging solutions",
            "Next commercial follow-up scheduled",
        ]

    exec_name = sales_person or "Field Executive"
    summary = f"{exec_name} completed on-site visit with {company or 'client'}. Discussed product specifications and supply schedule."
    executive_story = (
        f"{exec_name} engaged key decision makers at {company or 'client'}. "
        f"Highlights: {text[:220]}..."
        if len(text) > 220
        else f"{exec_name} engaged {company or 'client'}. Highlights: {text}"
    )

    cta = "Submit formal quotation with rate card and schedule technical trial follow-up."
    if "rfq" in text.lower():
        cta = "Send formal RFQ response with 23-51 micron specification sheets."
    elif "vendor code" in text.lower():
        cta = "Expedite vendor registration form submission and GST/ISO compliance documents."
    elif "sample" in text.lower():
        cta = "Dispatch trial sample rolls and follow up with QC manager on elongation test."

    return {
        "summary": summary,
        "executive_story": executive_story,
        "urgency_level": urgency,
        "recommended_cta": cta,
        "key_points": key_points[:4],
        "deal_sentiment": "positive" if urgency == "high" else "neutral",
        "model_used": "deterministic_offline_slm",
        "cost_usd": 0.0,
    }


@router.post("/synthesize-story")
def synthesize_story(
    payload: StorySynthesisIn,
    user: User = Depends(get_current_user),
):
    """Cost-effective Gemini Flash-Lite executive story synthesizer with offline fallback."""
    sales_person = payload.sales_person.strip() or "Field Executive"
    company = payload.company.strip() or "Client"
    raw_notes = payload.raw_notes.strip()

    if not settings.GEMINI_API_KEY:
        return _synthesize_offline_story(sales_person, company, raw_notes)

    try:
        from ..llm.providers import GeminiProvider

        provider = GeminiProvider(api_key=settings.GEMINI_API_KEY)
        system_instruction = (
            "You are an industrial sales intelligence assistant for Kalika Enterprises "
            "(stretch film manufacturer in MIDC Ahmednagar, 7-10 Tons/day capacity, 23-51 microns, 300% elongation). "
            "Synthesize the raw field sales visit note into concise executive intelligence. "
            "Output JSON with keys: summary (string, 1 sentence), executive_story (string, 2 sentences narrative), "
            "urgency_level ('high'|'medium'|'low'), recommended_cta (string, actionable next step), "
            "key_points (list of 3 short strings), deal_sentiment ('positive'|'neutral'|'at_risk')."
        )
        prompt = (
            f"Sales Executive: {sales_person}\n"
            f"Target Company: {company}\n"
            f"Raw Field Notes / Voice Transcript:\n{raw_notes}"
        )
        res = provider.generate(
            prompt=prompt,
            system=system_instruction,
            model=payload.model or "gemini-2.5-flash-lite",
            max_output_tokens=300,
            temperature=0.1,
            json_mode=True,
        )
        import json

        parsed = json.loads(res.text)
        parsed["model_used"] = res.model
        parsed["cost_usd"] = 0.0004  # ultra-low flash-lite cost tier
        return parsed
    except Exception:
        return _synthesize_offline_story(sales_person, company, raw_notes)


@router.get("/executive-stories")
def get_executive_stories(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Aggregate executive visit stories and performance summaries for Vikas Kumbharkar and Chandrakant Gadekar."""
    all_visits = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id).all()
    all_goals = db.query(SalesGoal).filter(SalesGoal.user_id == user.id).all()

    exec_configs = [
        {
            "name": "Vikas Kumbharkar",
            "aliases": ["Vikas Kumbharkar", "Vishal K", "Vikas K", "Vikas"],
            "territory": "MIDC Supa, Parner & Ahmednagar Industrial Corridor",
            "focus_product": "23-51 micron manual & machine stretch film, heavy-gauge protective packaging",
            "avatar_initials": "VK",
            "avatar_color": "#0ea5e9",
        },
        {
            "name": "Chandrakant Gadekar",
            "aliases": ["Chandrakant Gadekar", "Chandrakant G", "Chandrakant", "Gadekar"],
            "territory": "IndoSpace Industrial Park Ranjangaon & Shirur Auto/MNC Cluster",
            "focus_product": "300% high-elongation machine rolls, automated wrapping line qualification",
            "avatar_initials": "CG",
            "avatar_color": "#10b981",
        },
    ]

    executives_data = []
    for cfg in exec_configs:
        exec_visits = [
            v
            for v in all_visits
            if any(alias.lower() in (v.sales_person or "").lower() for alias in cfg["aliases"])
        ]
        exec_goals = [
            g
            for g in all_goals
            if any(alias.lower() in (g.sales_person or "").lower() for alias in cfg["aliases"])
        ]

        recent_stories = []
        for v in sorted(exec_visits, key=lambda x: str(x.visit_date or ""), reverse=True)[:5]:
            synth = _synthesize_offline_story(cfg["name"], v.company, v.notes or v.purpose)
            recent_stories.append(
                {
                    "visit_id": v.id,
                    "company": v.company,
                    "visit_date": v.visit_date,
                    "meet_person": v.meet_person or "Purchase Lead",
                    "purpose": v.purpose,
                    "outcome": v.outcome,
                    "follow_up_date": v.follow_up_date,
                    "location": v.meet_home_location or v.map_location or cfg["territory"],
                    "executive_story": synth["executive_story"],
                    "urgency_level": synth["urgency_level"],
                    "recommended_cta": v.next_action or synth["recommended_cta"],
                    "deal_sentiment": synth["deal_sentiment"],
                    "media_count": len(v.media or []),
                }
            )

        avg_goal_pct = (
            round(
                sum(
                    g.current_value / g.target_value * 100 for g in exec_goals if g.target_value > 0
                )
                / len(exec_goals),
                1,
            )
            if exec_goals
            else 0.0
        )

        executives_data.append(
            {
                "name": cfg["name"],
                "territory": cfg["territory"],
                "focus_product": cfg["focus_product"],
                "avatar_initials": cfg["avatar_initials"],
                "avatar_color": cfg["avatar_color"],
                "total_visits": len(exec_visits),
                "active_goals": [_goal_out(g) for g in exec_goals],
                "average_goal_achievement_pct": min(avg_goal_pct, 100.0),
                "recent_stories": recent_stories,
            }
        )

    return {
        "executives": executives_data,
        "total_team_visits": len(all_visits),
        "total_active_goals": len(all_goals),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# Single Visit Details & Media Upload (Parametrized /{visit_id})
# ---------------------------------------------------------------------------


@router.get("/{visit_id}")
def get_visit(visit_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _out(_owned(db, visit_id, user))


@router.patch("/{visit_id}")
def update_visit(
    visit_id: int,
    payload: VisitUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    visit = _owned(db, visit_id, user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(visit, field, value)
    visit.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(visit)
    return _out(visit)


@router.delete("/{visit_id}", status_code=204)
def delete_visit(
    visit_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    visit = _owned(db, visit_id, user)
    db.delete(visit)
    db.commit()


@router.post("/{visit_id}/media", status_code=201)
async def upload_media(
    visit_id: int,
    file: UploadFile = File(...),
    kind: str = Form(default="photo"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    visit = _owned(db, visit_id, user)
    if not file.filename:
        raise HTTPException(status_code=400, detail="A photo or video file is required")
    content_type = file.content_type or "application/octet-stream"
    if not (content_type.startswith("image/") or content_type.startswith("video/")):
        raise HTTPException(status_code=400, detail="Only image or video attachments are supported")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(data) > MAX_MEDIA_BYTES:
        raise HTTPException(status_code=413, detail="Attachment exceeds the 100 MB limit")
    suffix = Path(file.filename).suffix.lower()
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "-", Path(file.filename).stem)[:80] or "media"
    blob_name = f"{settings.GCS_PATH_VISITS}users/{user.id}/{visit.id}/{int(time.time())}-{safe_name}{suffix}"
    gcs = GCSStorage(bucket_name=settings.GCS_BUCKET_MEDIA)
    if not gcs.available:
        raise HTTPException(
            status_code=503, detail="GCS media storage is not configured; set ADC credentials"
        )
    if not gcs.upload_bytes(blob_name, data, content_type):
        raise HTTPException(status_code=502, detail="Attachment upload to GCS failed")
    item = {
        "kind": kind,
        "name": file.filename,
        "gcs_path": blob_name,
        "content_type": content_type,
        "size_bytes": len(data),
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }
    visit.media = [*(visit.media or []), item]
    db.commit()
    db.refresh(visit)
    return item
