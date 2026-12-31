"""Unified sales-activity index built on the existing ``journey_events`` table.

Design rules
------------
* ``journey_events`` is the ONLY activity store. The four message tables, ERP,
  Tally and Goals remain authoritative for their own records.
* ``record_activity`` is the core writer (used by API routers which own a
  session). ``track_activity_safe`` uses a separate short-lived session so a
  failed activity write can never roll back a WhatsApp/campaign send.
* ``sales_activity_summary`` is the single cached aggregation used by the
  existing dashboard summary endpoint and the sales-activity router.
"""

from __future__ import annotations

import logging
import re
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from .database import SessionLocal
from .models import (
    Campaign,
    Contact,
    ErpOrder,
    JourneyEvent,
    MarketingCompany,
    SalesGoal,
)

logger = logging.getLogger(__name__)

ACTIVITY_TYPES = (
    "call",
    "whatsapp",
    "email",
    "follow_up",
    "deal",
    "milestone",
    "stage",
)
WHATSAPP_SENT_STATES = ("sent", "delivered", "read", "opened", "clicked")
WHATSAPP_PENDING_STATES = ("pending", "pending_review", "approved", "queued")
CUSTOMER_STAGES = (
    "awareness",
    "interest",
    "evaluation",
    "purchase",
    "onboarding",
    "retention",
    "advocacy",
)

_summary_cache: dict[tuple[int, int], tuple[float, dict[str, Any]]] = {}
SUMMARY_CACHE_TTL = 60.0


def invalidate_summary_cache() -> None:
    _summary_cache.clear()


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def parse_occurred_at(value: Any) -> datetime:
    """Parse a date/datetime/ISO string, falling back to now (never raises)."""
    if isinstance(value, datetime):
        return value.replace(tzinfo=None)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day)
    if value:
        text = str(value).strip()
        try:
            return datetime.fromisoformat(text.replace("Z", "+00:00")).replace(tzinfo=None)
        except ValueError:
            pass
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
            try:
                return datetime.strptime(text[:10], fmt)
            except ValueError:
                continue
    return utcnow()


def normalise_company_key(value: str) -> str:
    clean = re.sub(r"\s+", " ", (value or "").strip()).lower()
    clean = re.sub(r"[^a-z0-9 ]+", " ", clean)
    clean = re.sub(r"\b(pvt|private|ltd|limited|llp|inc|co|company)\b", " ", clean)
    return re.sub(r"\s+", " ", clean).strip()[:255]


def _stage_for(activity_type: str, supplied: str) -> str:
    if supplied in CUSTOMER_STAGES:
        return supplied
    return {
        "call": "interest",
        "whatsapp": "interest",
        "email": "interest",
        "follow_up": "evaluation",
        "deal": "purchase",
        "milestone": "retention",
    }.get(activity_type, "awareness")


def _touch_company(db: Session, row: JourneyEvent) -> None:
    """Keep denormalised last-activity pointers on the contact row in sync."""
    company = None
    if row.contact_id:
        company = (
            db.query(MarketingCompany)
            .filter(
                MarketingCompany.user_id == row.user_id,
                MarketingCompany.id == row.contact_id,
            )
            .first()
        )
    if company is None and row.company_key:
        company = (
            db.query(MarketingCompany)
            .filter(
                MarketingCompany.user_id == row.user_id,
                MarketingCompany.company_key == row.company_key,
            )
            .first()
        )
        if company is not None and not row.contact_id:
            row.contact_id = company.id
    if company is None:
        phone_key = str((row.meta or {}).get("phone_key") or "")
        if phone_key:
            company = (
                db.query(MarketingCompany)
                .filter(
                    MarketingCompany.user_id == row.user_id,
                    MarketingCompany.phone_key == phone_key,
                )
                .first()
            )
    if company is None:
        return
    if not row.company_key:
        row.company_key = company.company_key
    company.last_activity_at = row.occurred_at or row.created_at or utcnow()
    if row.channel:
        company.last_channel = row.channel[:32]
    if row.outcome:
        company.last_status = row.outcome[:32]


def record_activity(
    db: Session,
    user_id: int,
    *,
    activity_type: str,
    event: str,
    contact_id: int = 0,
    company_key: str = "",
    channel: str = "",
    outcome: str = "",
    executive: str = "",
    value_inr: float = 0.0,
    occurred_at: Any = None,
    source_ref: str = "",
    detail: str = "",
    meta: dict | None = None,
    stage: str = "",
    customer_type: str = "lead",
) -> JourneyEvent | None:
    """Write one activity row. ``source_ref`` provides idempotent mirroring."""
    if activity_type not in ACTIVITY_TYPES:
        activity_type = "stage"
    occurred = parse_occurred_at(occurred_at)

    row = None
    if source_ref:
        row = (
            db.query(JourneyEvent)
            .filter(JourneyEvent.user_id == user_id, JourneyEvent.source_ref == source_ref)
            .first()
        )
    if row is None:
        row = JourneyEvent(
            user_id=user_id,
            contact_id=contact_id or 0,
            company_key=(company_key or "")[:255],
            customer_type=customer_type,
            stage=_stage_for(activity_type, stage),
            event=(event or activity_type)[:64],
            channel=(channel or "")[:32],
            detail=(detail or "")[:10000],
            meta=meta or {},
            activity_type=activity_type,
            outcome=(outcome or "")[:64],
            executive=(executive or "")[:128],
            value_inr=float(value_inr or 0),
            occurred_at=occurred,
            source_ref=(source_ref or "")[:128],
        )
        db.add(row)
        db.flush()
        _touch_company(db, row)
        return row

    # Idempotent re-send: only advance the outcome/status, never duplicate.
    updated = False
    if outcome and outcome != row.outcome:
        row.outcome = outcome[:64]
        updated = True
    if detail and detail != row.detail:
        row.detail = detail[:10000]
        updated = True
    if updated:
        db.flush()
        _touch_company(db, row)
    return row


def track_activity_safe(**kwargs: Any) -> None:
    """Fire-and-forget activity mirror on a separate session.

    Existing send paths call this; a failure here must never change the send's
    response contract or roll back its transaction.
    """
    try:
        db: Session = SessionLocal()
        try:
            record_activity(db, **kwargs)
            db.commit()
            invalidate_summary_cache()
        except Exception:  # pragma: no cover - defensive, log only
            db.rollback()
            logger.exception("sales activity mirror failed: %s", kwargs.get("source_ref"))
        finally:
            db.close()
    except Exception:  # pragma: no cover - session creation itself failed
        logger.exception("sales activity session unavailable")


def apply_call_log(db: Session, user_id: int, rows: list[dict[str, Any]]) -> int:
    """Mirror the workbook's ``Sheet3`` daily calling log into the index.

    One activity row per day, carrying the REAL aggregate counts in ``meta``.
    ``source_ref`` makes repeated imports idempotent.
    """
    applied = 0
    for item in rows:
        day = item.get("date") or ""
        calls = int(item.get("calls") or 0)
        if not calls:
            continue
        ref = f"call_log:{day}" if day else f"call_log:row:{item.get('source_row')}"
        existing = (
            db.query(JourneyEvent)
            .filter(JourneyEvent.user_id == user_id, JourneyEvent.source_ref == ref)
            .first()
        )
        meta = {
            "calls": calls,
            "answered": int(item.get("answered") or 0),
            "requirements_sent": int(item.get("requirements_sent") or 0),
            "quotations_sent": int(item.get("quotations_sent") or 0),
            "source": "Sheet3 daily calling log",
        }
        detail = (
            f"{calls} calls / {meta['answered']} answered / "
            f"{meta['requirements_sent']} requirements & details sent / "
            f"{meta['quotations_sent']} quotations sent"
        )
        if existing is not None:
            if existing.meta != meta:
                existing.meta = meta
                existing.detail = detail
                applied += 1
            continue
        record_activity(
            db,
            user_id,
            activity_type="call",
            event="daily_call_log",
            channel="call",
            outcome="daily_summary",
            occurred_at=day or None,
            source_ref=ref,
            detail=detail,
            meta=meta,
            stage="interest",
        )
        applied += 1
    return applied


def activity_timeline(
    db: Session, user_id: int, contact_id: int, limit: int = 100
) -> list[dict[str, Any]]:
    rows = (
        db.query(JourneyEvent)
        .filter(JourneyEvent.user_id == user_id, JourneyEvent.contact_id == contact_id)
        .order_by(JourneyEvent.occurred_at.desc(), JourneyEvent.id.desc())
        .limit(max(1, min(limit, 500)))
        .all()
    )
    return [_activity_out(row) for row in rows]


def _activity_out(row: JourneyEvent) -> dict[str, Any]:
    return {
        "id": row.id,
        "contact_id": row.contact_id,
        "company_key": row.company_key or "",
        "activity_type": row.activity_type or "",
        "event": row.event or "",
        "channel": row.channel or "",
        "outcome": row.outcome or "",
        "executive": row.executive or "",
        "value_inr": float(row.value_inr or 0),
        "stage": row.stage or "",
        "detail": row.detail or "",
        "meta": row.meta or {},
        "source_ref": row.source_ref or "",
        "occurred_at": row.occurred_at.isoformat() if row.occurred_at else "",
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }


def _event_time(row: JourneyEvent) -> datetime:
    return row.occurred_at or row.created_at or utcnow()


def _numeric_meta_calls(row: JourneyEvent) -> int:
    meta = row.meta or {}
    return int(meta.get("calls") or 1)


def goal_progress_from_activity(db: Session, user_id: int, goal: SalesGoal) -> float:
    """Compute a goal's current value from real activity records.

    Manual goal creation/updates are preserved; this only *derives* a value so
    the dashboard never shows constant-driven progress.
    """
    from .models import CompanyVisit

    metric = (goal.metric_type or "").lower()
    person = (goal.sales_person or "").strip()
    events = db.query(JourneyEvent).filter(JourneyEvent.user_id == user_id).limit(20000).all()

    def for_person(rows: list[JourneyEvent]) -> list[JourneyEvent]:
        if not person:
            return rows
        return [e for e in rows if person.lower() in (e.executive or "").lower()]

    own = for_person(events)
    # When no activity is attributed to any executive yet, team-level records
    # (e.g. the workbook's daily calling log) are the only real data available.
    if person and not any((e.executive or "").strip() for e in events):
        own = events
    visits = db.query(CompanyVisit).filter(CompanyVisit.user_id == user_id).limit(20000).all()
    own_visits = [
        v for v in visits if not person or person.lower() in (v.sales_person or "").lower()
    ]

    if "visit" in metric:
        return float(len(own_visits))
    if "trial" in metric:
        return float(len([v for v in own_visits if "trial" in (v.visit_type or "").lower()]))
    if "call" in metric:
        return float(sum(_numeric_meta_calls(e) for e in own if e.activity_type == "call"))
    if "whatsapp" in metric or "message" in metric:
        return float(
            len(
                [
                    e
                    for e in own
                    if e.activity_type == "whatsapp" and e.outcome in WHATSAPP_SENT_STATES
                ]
            )
        )
    if "deal" in metric or "won" in metric or "revenue" in metric:
        return float(len([e for e in own if e.activity_type == "deal" and e.outcome == "won"]))
    if "lead" in metric or "code" in metric:
        return float(len([e for e in own if e.activity_type in ("stage", "milestone")]))
    return float(len(own))


def sales_activity_summary(db: Session, user_id: int, days: int = 30) -> dict[str, Any]:
    """Single cached aggregation used by the existing dashboard summary."""
    days = max(1, min(days, 365))
    key = (user_id, days)
    cached = _summary_cache.get(key)
    if cached and time.monotonic() - cached[0] < SUMMARY_CACHE_TTL:
        return cached[1]

    today = date.today()
    cutoff = datetime.combine(today - timedelta(days=days - 1), datetime.min.time())

    companies = db.query(MarketingCompany).filter(MarketingCompany.user_id == user_id).all()
    total_contacts = (
        db.query(func.count(Contact.id)).filter(Contact.user_id == user_id).scalar() or 0
    )
    goals = db.query(SalesGoal).filter(SalesGoal.user_id == user_id).all()
    campaigns = db.query(Campaign).filter(Campaign.user_id == user_id).limit(200).all()

    events = (
        db.query(JourneyEvent)
        .filter(JourneyEvent.user_id == user_id)
        .order_by(JourneyEvent.occurred_at.desc(), JourneyEvent.id.desc())
        .limit(20000)
        .all()
    )
    in_range = [e for e in events if _event_time(e) >= cutoff]

    by_type = Counter(e.activity_type or "" for e in in_range)
    # Headline counters are all-time real records; range-bound activity is
    # reported separately in daily/weekly/monthly series.
    call_events_all = [e for e in events if e.activity_type == "call"]
    call_events = [e for e in in_range if e.activity_type == "call"]
    calls_made = sum(_numeric_meta_calls(e) for e in call_events_all)
    calls_made_period = sum(_numeric_meta_calls(e) for e in call_events)
    call_outcomes = Counter(
        e.outcome for e in call_events_all if e.outcome and e.outcome != "daily_summary"
    )

    wa_all = [e for e in events if e.activity_type == "whatsapp"]
    wa_status = Counter(e.outcome for e in wa_all)
    whatsapp_sent = sum(wa_status[s] for s in WHATSAPP_SENT_STATES)
    whatsapp_pending = sum(wa_status[s] for s in WHATSAPP_PENDING_STATES)
    whatsapp_failed = wa_status.get("failed", 0)
    whatsapp_delivered = wa_status.get("delivered", 0)
    whatsapp_read = wa_status.get("read", 0)

    # Follow-ups: real fields on the contact master + completion events.
    due = overdue = completed = 0
    for company in companies:
        follow_date = (company.follow_up_date or "")[:10]
        is_completed = bool(company.follow_up_completed_at) and (
            not follow_date or company.follow_up_completed_at >= follow_date
        )
        if is_completed:
            completed += 1
        if not follow_date or is_completed:
            continue
        if follow_date <= today.isoformat():
            due += 1
        if follow_date < today.isoformat():
            overdue += 1
    completed_events = len(
        [
            e
            for e in in_range
            if e.activity_type == "follow_up" and e.outcome in ("completed", "done")
        ]
    )
    follow_up_history = sorted(
        (_activity_out(e) for e in in_range if e.activity_type == "follow_up"),
        key=lambda x: x["occurred_at"],
        reverse=True,
    )[:50]

    # Deals: single active deal per company (no duplicate deal table).
    won = [c for c in companies if (c.deal_status or c.sales_progress) == "won"]
    lost = [c for c in companies if (c.deal_status or c.sales_progress) == "lost"]
    total_deal_value = round(sum(float(c.deal_value or 0) for c in won), 2)
    erp_order_value = db.query(func.coalesce(func.sum(ErpOrder.total_value), 0.0)).scalar() or 0.0

    funnel_counts = Counter(c.funnel_stage or "awareness" for c in companies)
    funnel = [
        {"stage": stage, "count": funnel_counts.get(stage, 0)}
        for stage in ("awareness", "interest", "decision", "action")
    ]
    journey_stages = Counter(e.stage for e in in_range if e.stage)
    sales_progress = Counter(c.sales_progress or "new" for c in companies)
    call_to_deal_conversion = round((len(won) / calls_made * 100) if calls_made else 0, 2)

    # Executive performance from real activity + field goals.
    exec_map: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "executive": "",
            "calls": 0,
            "whatsapp_sent": 0,
            "deals_won": 0,
            "deal_value": 0.0,
            "activities": 0,
        }
    )
    for e in in_range:
        name = (e.executive or "").strip()
        if not name:
            continue
        slot = exec_map[name]
        slot["executive"] = name
        slot["activities"] += 1
        if e.activity_type == "call":
            slot["calls"] += _numeric_meta_calls(e)
        if e.activity_type == "whatsapp" and e.outcome in WHATSAPP_SENT_STATES:
            slot["whatsapp_sent"] += 1
        if e.activity_type == "deal" and e.outcome == "won":
            slot["deals_won"] += 1
            slot["deal_value"] += float(e.value_inr or 0)
    for goal in goals:
        name = (goal.sales_person or "").strip()
        if name and name not in exec_map:
            exec_map[name]["executive"] = name
    executives = sorted(exec_map.values(), key=lambda x: x["activities"], reverse=True)[:20]

    # Daily / weekly / monthly activity (real event timestamps).
    daily: dict[str, dict[str, int]] = defaultdict(
        lambda: {"calls": 0, "whatsapp": 0, "follow_ups": 0, "deals": 0, "total": 0}
    )
    weekly: dict[str, int] = Counter()
    monthly: dict[str, int] = Counter()
    for e in in_range:
        when = _event_time(e)
        d = when.date().isoformat()
        slot = daily[d]
        slot["total"] += 1
        if e.activity_type == "call":
            slot["calls"] += _numeric_meta_calls(e)
        elif e.activity_type == "whatsapp":
            slot["whatsapp"] += 1
        elif e.activity_type == "follow_up":
            slot["follow_ups"] += 1
        elif e.activity_type == "deal":
            slot["deals"] += 1
        iso = when.isocalendar()
        weekly[f"{iso.year}-W{iso.week:02d}"] += 1
        monthly[when.strftime("%Y-%m")] += 1
    daily_rows = [{"day": d, **daily[d]} for d in sorted(daily)]

    # Milestone progress from SalesGoal + milestone-achieved events.
    achieved = Counter((e.detail or "").strip() for e in in_range if e.activity_type == "milestone")
    milestones = []
    for goal in goals:
        target = float(goal.target_value or 0)
        current = float(goal.current_value or 0)
        # Prefer activity-derived progress; fall back to the manually maintained
        # value only while no matching activity exists yet.
        derived = goal_progress_from_activity(db, user_id, goal)
        effective = derived if derived > 0 else current
        pct = round(min(effective / target * 100, 100), 1) if target > 0 else 0.0
        title = goal.title or ""
        milestones.append(
            {
                "id": goal.id,
                "title": title,
                "sales_person": goal.sales_person or "",
                "metric_type": goal.metric_type or "",
                "target_value": target,
                "current_value": current,
                "activity_value": derived,
                "effective_value": effective,
                "unit": goal.unit or "",
                "period": goal.period or "",
                "status": goal.status or "",
                "progress_pct": pct,
                "achieved_count": achieved.get(title, 0),
            }
        )
    milestone_progress = (
        round(sum(m["progress_pct"] for m in milestones) / len(milestones), 1)
        if milestones
        else 0.0
    )

    campaign_performance = [
        {
            "id": c.id,
            "name": c.name,
            "channel": c.channel or "",
            "status": c.status or "",
            "total": c.total or 0,
            "sent": c.sent_count or 0,
            "failed": c.failed_count or 0,
        }
        for c in campaigns
    ]

    result: dict[str, Any] = {
        "days": days,
        "generated_at": utcnow().isoformat(),
        "totals": {
            "total_marketing_companies": len(companies),
            "total_contacts": int(total_contacts),
            "calls_made": calls_made,
            "calls_made_period": calls_made_period,
            "whatsapp_sent": whatsapp_sent,
            "whatsapp_pending": whatsapp_pending,
            "whatsapp_failed": whatsapp_failed,
            "whatsapp_delivered": whatsapp_delivered,
            "whatsapp_read": whatsapp_read,
            "follow_ups_due": due,
            "follow_ups_overdue": overdue,
            "follow_ups_completed": completed + completed_events,
            "deals_won": len(won),
            "deals_lost": len(lost),
            "total_deal_value": total_deal_value,
            "erp_orders_value": round(float(erp_order_value), 2),
            "call_to_deal_conversion_pct": call_to_deal_conversion,
            "milestone_progress_pct": milestone_progress,
            "activities": len(in_range),
        },
        "by_activity_type": dict(by_type),
        "call_outcomes": dict(call_outcomes),
        "whatsapp_status": dict(wa_status),
        "sales_conversion_funnel": funnel,
        "journey_stages": dict(journey_stages),
        "sales_progress": dict(sales_progress),
        "executives": executives,
        "campaign_performance": campaign_performance,
        "milestones": milestones,
        "follow_up_history": follow_up_history,
        "daily": daily_rows,
        "weekly": [{"week": k, "total": v} for k, v in sorted(weekly.items())],
        "monthly": [{"month": k, "total": v} for k, v in sorted(monthly.items())],
        "sources": {
            "activity": "journey_events",
            "contacts": "marketing_companies + contacts",
            "deals": "marketing_companies (ERP/Tally remain authoritative for orders)",
        },
    }
    _summary_cache[key] = (time.monotonic(), result)
    return result
