"""Kalika command-center dashboard — one aggregated call for the home screen.

GET /api/dashboard/summary
  platform   -> API count, GCP services, integrations (numbers for the stat cards)
  erp        -> dispatch / orders / delivery stats + top companies (from ERP sync tables)
  social     -> YouTube / LinkedIn / Reddit / WhatsApp metrics
  voice      -> transcription pipeline numbers + tone stats
  comms      -> email connections, campaigns, outreach numbers
  team       -> pending field updates / rate reviews awaiting approval
  tally      -> Kalika sales-register value, invoices, buyers, monthly trend
  recommendations -> rule-based daily actions for the sales team
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..erp_sync import dispatch_stats, forecast, latest_report_date, orders_stats
from ..governance.gcp_verify import verify_environment
from ..instore_mail import load_insights
from ..models import (
    Campaign,
    CampaignMessage,
    CompanyVisit,
    Contact,
    EmailConnection,
    ErpDispatch,
    Feedback,
    JourneyEvent,
    LinkedInProfile,
    RedditPost,
    SalesGoal,
    SyncRun,
    TeamMessage,
    User,
    VoiceTranscript,
    WhatsAppMessage,
)
from ..sales_activity import sales_activity_summary
from ..security import get_current_user
from ..tally_sync import tally_stats
from ..unified_contacts import build_unified_contacts

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

_ROUTE_COUNT: int | None = None


def _api_count(request: Request) -> int:
    global _ROUTE_COUNT
    if _ROUTE_COUNT is None:
        _ROUTE_COUNT = len(
            {r.path for r in request.app.routes if getattr(r, "path", "").startswith("/api")}
        )
    return _ROUTE_COUNT


def _gcp_services() -> list[dict]:
    try:
        report = verify_environment(deep=False)
    except Exception:  # noqa: BLE001 - never break the dashboard on verify failure
        return []
    services = []
    for name, check in (report.get("checks") or {}).items():
        services.append(
            {
                "service": name,
                "ok": bool(check.get("ok")),
                "detail": check.get("detail", ""),
            }
        )
    return services


def _recommendations(
    db: Session,
    erp: dict,
    social: dict,
    voice: dict,
    tally: dict | None = None,
    instore: dict | None = None,
    field: dict | None = None,
) -> list[dict]:
    recs: list[dict] = []
    if instore is not None and not instore.get("data_available"):
        recs.append(
            {
                "priority": "medium",
                "area": "Instore mails",
                "text": "No mail insights yet ? run Instore mails ? Sync to extract mailbox mail and link senders to contacts.",
            }
        )
    if instore is not None and instore.get("missing_links", 0):
        recs.append(
            {
                "priority": "high",
                "area": "Instore mails",
                "text": f"{instore['missing_links']} mail sender(s) are not in contacts ? complete the contact links before the next follow-up.",
            }
        )
    if field is not None and field.get("pending_followups", 0):
        recs.append(
            {
                "priority": "medium",
                "area": "Field desk",
                "text": f"{field['pending_followups']} company visit follow-up(s) are due ? review location, previous discussion and next action.",
            }
        )
    if tally is not None and not tally.get("data_available"):
        recs.append(
            {
                "priority": "medium",
                "area": "Tally sales",
                "text": "No Kalika Tally sales synced yet — ask an admin to sync kalika_sales2026/ or upload the latest Sales Register.",
            }
        )
    pending = erp.get("pending_followup", 0)
    if pending:
        recs.append(
            {
                "priority": "high",
                "area": "Dispatch",
                "text": f"{pending} dispatch lines are not Completed — schedule follow-up calls with those customers today.",
            }
        )
    completion = (erp.get("funnel") or {}).get("completion_pct", 0)
    if completion and completion < 60:
        recs.append(
            {
                "priority": "high",
                "area": "Delivery",
                "text": f"Delivery completion is {completion}% — below the 60% floor. Review plant-wise backlog.",
            }
        )
    if not social.get("youtube", {}).get("cached_stats"):
        recs.append(
            {
                "priority": "medium",
                "area": "YouTube",
                "text": "YouTube channel stats not synced yet — ask an admin to run YouTube sync for daily view metrics.",
            }
        )
    if voice.get("pending_review", 0):
        recs.append(
            {
                "priority": "medium",
                "area": "Field updates",
                "text": f"{voice['pending_review']} field update(s) waiting for approve/reject in the team review queue.",
            }
        )
    stale_contacts = db.query(Contact).count()
    if stale_contacts < 50:
        recs.append(
            {
                "priority": "low",
                "area": "Pipeline",
                "text": "Contact base is small — run a GCS import or scraper sweep to top up the funnel.",
            }
        )
    if not recs:
        recs.append(
            {
                "priority": "low",
                "area": "All clear",
                "text": "No blockers — keep the daily review cadence.",
            }
        )
    return recs


@router.get("/summary")
def dashboard_summary(
    request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    day = latest_report_date(db)
    d = dispatch_stats(db, day)
    o = orders_stats(db, day)

    top_customers = (
        (
            db.query(ErpDispatch.customer, func.sum(ErpDispatch.dispatched_qty))
            .filter(ErpDispatch.report_date == day)
            .group_by(ErpDispatch.customer)
            .order_by(func.sum(ErpDispatch.dispatched_qty).desc())
            .limit(6)
            .all()
        )
        if day
        else []
    )

    from ..models import IntegrationSetting

    yt_stats_row = (
        db.query(IntegrationSetting)
        .filter(IntegrationSetting.key == "youtube_channel_stats")
        .first()
    )
    youtube_stats = json.loads(yt_stats_row.value) if yt_stats_row and yt_stats_row.value else None

    linkedin_count = db.query(LinkedInProfile).count()
    reddit_count = db.query(RedditPost).count()
    wa_pending = (
        db.query(WhatsAppMessage).filter(WhatsAppMessage.status.in_(("queued", "pending"))).count()
    )

    vt = db.query(VoiceTranscript)
    voice_total = vt.count()
    voice_done = vt.filter(VoiceTranscript.status == "done").count()
    voice_recent = vt.order_by(VoiceTranscript.id.desc()).limit(5).all()

    pending_field = db.query(TeamMessage).filter(TeamMessage.status == "pending").count()

    erp_block = {
        "report_date": day,
        "funnel": {
            "orders": o.get("records", 0),
            "orders_value": o.get("total_value", 0),
            "scheduled_qty": d.get("scheduled_qty", 0),
            "dispatched_qty": d.get("dispatched_qty", 0),
            "completion_pct": d.get("completion_pct", 0),
        },
        "status_breakdown": d.get("by_status", {}),
        "customers": d.get("customers", 0),
        "top_customers": [
            {"customer": c, "dispatched_qty": float(q or 0)} for c, q in top_customers
        ],
        "pending_followup": db.query(ErpDispatch)
        .filter(ErpDispatch.report_date == day, ErpDispatch.status != "Completed")
        .count()
        if day
        else 0,
        "forecast": forecast(db, months=6),
    }

    social_block = {
        "youtube": {"cached_stats": youtube_stats},
        "linkedin_profiles": linkedin_count,
        "reddit_posts": reddit_count,
        "whatsapp_queued": wa_pending,
    }

    voice_block = {
        "total": voice_total,
        "done": voice_done,
        "pending_review": pending_field,
        "recent": [
            {
                "id": t.id,
                "file_name": t.file_name,
                "status": t.status,
                "tone": (t.tone or {}).get("overall", ""),
                "created_at": str(t.created_at),
            }
            for t in voice_recent
        ],
    }

    comms_block = {
        "email_connections": db.query(EmailConnection).count(),
        "campaigns": db.query(Campaign).count(),
        "campaign_messages_sent": db.query(CampaignMessage)
        .filter(CampaignMessage.status == "sent")
        .count(),
        "feedback": db.query(Feedback).count(),
    }

    team_block = {
        "pending_approvals": pending_field,
        "messages_today": db.query(TeamMessage)
        .filter(func.date(TeamMessage.created_at) == func.date(func.now()))
        .count(),
    }

    last_sync = (
        db.query(SyncRun)
        .filter(SyncRun.job == "erp_dispatch_sync")
        .order_by(SyncRun.id.desc())
        .first()
    )
    tally_block = tally_stats(db)

    instore_raw = load_insights()
    instore_insights = instore_raw.get("insights", {})
    instore_block = {
        "data_available": bool(instore_raw.get("data_available")),
        "generated_at": instore_raw.get("generated_at"),
        "source": instore_raw.get("source", {}),
        "total": instore_insights.get("total", 0),
        "linked": instore_insights.get("linked", 0),
        "unlinked": instore_insights.get("unlinked", 0),
        "by_intent": instore_insights.get("by_intent", {}),
        "attachments": instore_insights.get("attachments", 0),
        "attachment_purposes": instore_insights.get("attachment_purposes", {}),
        "high_priority": instore_insights.get("high_priority", 0),
        "accuracy_pct": instore_insights.get("accuracy_pct", 0),
        "forecast_next_month_mails": instore_insights.get("forecast_next_month_mails", 0),
        "missing_links": (instore_raw.get("missing_links") or {}).get("count", 0),
        "missing_samples": (instore_raw.get("missing_links") or {}).get("samples", [])[:5],
        "graph_stats": (instore_raw.get("graph") or {}).get("stats", {}),
        "latest": (instore_raw.get("mails") or [])[:6],
    }

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    month = today[:7]
    visits = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id)
    visit_rows = (
        visits.order_by(CompanyVisit.visit_date.desc(), CompanyVisit.id.desc()).limit(6).all()
    )
    by_person = {
        name or "unassigned": int(count)
        for name, count in visits.with_entities(
            CompanyVisit.sales_person, func.count(CompanyVisit.id)
        )
        .group_by(CompanyVisit.sales_person)
        .all()
    }
    field_block = {
        "visits": visits.count(),
        "companies": visits.with_entities(func.count(func.distinct(CompanyVisit.company))).scalar()
        or 0,
        "this_month": visits.filter(CompanyVisit.visit_date.like(f"{month}%")).count(),
        "pending_followups": visits.filter(
            CompanyVisit.follow_up_date >= today, CompanyVisit.status != "closed"
        ).count(),
        "by_sales_person": dict(sorted(by_person.items(), key=lambda item: -item[1])[:8]),
        "latest": [
            {
                "id": row.id,
                "company": row.company,
                "contact_name": row.contact_name,
                "visit_date": row.visit_date,
                "meet_person": row.meet_person,
                "meet_home_location": row.meet_home_location,
                "previous_discussion": row.previous_discussion,
                "mail_chat_details": row.mail_chat_details,
                "map_location": row.map_location,
                "outcome": row.outcome,
                "next_action": row.next_action,
                "follow_up_date": row.follow_up_date,
                "status": row.status,
            }
            for row in visit_rows
        ],
    }

    # Critical chat notifications: Only high-priority actionable items
    critical_chat_notifications = []
    if instore_block.get("missing_links", 0) > 0:
        critical_chat_notifications.append(
            {
                "id": "crit-instor-missing",
                "type": "action_required",
                "priority": "high",
                "title": "Unlinked SCM Inquiries",
                "message": f"{instore_block['missing_links']} incoming RFQ sender(s) are not linked in contacts.",
                "cta_action": "Link SCM Contacts",
                "route": "/contacts",
            }
        )
    if erp_block.get("pending_followup", 0) > 0:
        critical_chat_notifications.append(
            {
                "id": "crit-erp-followup",
                "type": "dispatch_alert",
                "priority": "high",
                "title": "Pending Dispatch Follow-up",
                "message": f"{erp_block['pending_followup']} dispatch orders pending follow-up with factory clients.",
                "cta_action": "Review Dispatch",
                "route": "/erp",
            }
        )
    if pending_field > 0:
        critical_chat_notifications.append(
            {
                "id": "crit-field-approval",
                "type": "approval_required",
                "priority": "medium",
                "title": "Field Updates Awaiting Review",
                "message": f"{pending_field} field visit note(s) awaiting executive sign-off.",
                "cta_action": "Review Field Log",
                "route": "/field",
            }
        )

    # Unified Field Operations Hub - derived from real visits, goals and
    # milestone events (no hardcoded milestone counts or narrative strings).
    visit_rows = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id).limit(20000).all()
    goal_rows = db.query(SalesGoal).filter(SalesGoal.user_id == user.id).all()
    milestone_rows = (
        db.query(JourneyEvent)
        .filter(JourneyEvent.user_id == user.id, JourneyEvent.activity_type == "milestone")
        .limit(200)
        .all()
    )
    executives = sorted(
        {(v.sales_person or "").strip() for v in visit_rows if (v.sales_person or "").strip()}
    )
    field_hub = {
        "summary": {
            "total_historical_visits": len(visit_rows),
            "milestones_achieved": len(milestone_rows),
            "active_field_executives": executives,
            "active_goals": len(goal_rows),
            "this_month_visits": field_block.get("this_month", 0),
            "pending_followups": field_block.get("pending_followups", 0),
        },
        "tracker_kpi": field_block,
        "executive_story_points": [
            {
                "executive": person,
                "visits": len([v for v in visit_rows if (v.sales_person or "").strip() == person]),
                "goals": len([g for g in goal_rows if (g.sales_person or "").strip() == person]),
                "milestones": len(
                    [m for m in milestone_rows if person.lower() in (m.executive or "").lower()]
                ),
            }
            for person in executives
        ],
    }

    # Single cached aggregation of real sales activity (no demo analytics).
    sales_activity = sales_activity_summary(db, user.id, days=30)
    unified_stats = build_unified_contacts(db, user, view="all", limit=1, offset=0)["stats"]

    gcp = _gcp_services()
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "platform": {
            "api_endpoints": _api_count(request),
            "gcp_services": gcp,
            "gcp_healthy": sum(1 for s in gcp if s["ok"]),
            "env": request.app.state.db_ready and "ready" or "degraded",
            "erp_last_sync": {"status": last_sync.status, "finished_at": str(last_sync.finished_at)}
            if last_sync
            else None,
        },
        "erp": erp_block,
        "social": social_block,
        "voice": voice_block,
        "comms": comms_block,
        "team": team_block,
        "tally": tally_block,
        "instore": instore_block,
        "field": field_block,
        "field_hub": field_hub,
        "sales_activity": sales_activity,
        "unified_contacts": unified_stats,
        "critical_chat_notifications": critical_chat_notifications,
        "recommendations": _recommendations(
            db, erp_block, social_block, voice_block, tally_block, instore_block, field_block
        ),
    }
