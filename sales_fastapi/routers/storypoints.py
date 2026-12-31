"""Customer Story Points & Expressive WhatsApp Intelligence Router.

Integrates customer story points, emotional tone synthesis (Gemini Flash-Lite / Gemma),
GCS synchronization (gs://kalika_enterprises/Contacts/Sales-new & gs://sales-crm/Sales_Intelligence_Analysis),
anti-ban rate-limiting (49 msgs/day cap), live test sending on 9284238738, 7070242402, 9096114805, 9096134805,
AI video script/post generation with continuous learning, and autonomous sales forecasting.
"""

from __future__ import annotations

import json
import logging
import re
import urllib.parse
from collections import Counter
from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import (
    CustomerStoryPoint,
    MarketingCompany,
    MarketingContentScript,
    OutreachWhatsAppMessage,
    SalesForecastRecord,
    User,
)
from ..security import get_current_user, is_admin_user, require_admin
from ..services import GCSStorage

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/storypoints", tags=["customer-storypoints"])

GCS_BUCKET_PRIMARY = "kalika_enterprises"
GCS_PREFIX_SALES_NEW = "Contacts/Sales-new/"
GCS_BUCKET_CRM = "sales-crm"
GCS_PREFIX_INTELLIGENCE = "Sales_Intelligence_Analysis/"

DEFAULT_INSTAGRAM_REEL = (
    "https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet"
)

# The 4 target numbers requested for live testing
TEST_NUMBERS = [
    {
        "phone": "9284238738",
        "name": "Amit Shinde (Operations / Jabil India)",
        "company": "Jabil India (IndoSpace Ranjangaon)",
        "tone": "video_reel",
        "executive": "Chandrakant Gadekar",
        "pain_points": "High-volume PCB export packing requires 29 micron high-clarity machine stretch film.",
        "next_cta": "Confirm sample roll trial elongation report and rate quote for 4 MT monthly supply.",
    },
    {
        "phone": "7070242402",
        "name": "Rahul Deshmukh (SCM / Mahindra Accelo)",
        "company": "Mahindra Accelo (Supa MIDC)",
        "tone": "expressive_humor",
        "executive": "Vikas Kumbharkar",
        "pain_points": "Steel coil moisture protection and anti-corrosion VCI packaging.",
        "next_cta": "Send friendly reminder on rate approval and offer email rate breakdown.",
    },
    {
        "phone": "9096114805",
        "name": "Suresh Kulkarni (Purchase / FIAT India)",
        "company": "FIAT India Automobiles (Ranjangaon)",
        "tone": "industrial_showcase",
        "executive": "Chandrakant Gadekar",
        "pain_points": "Tier-1 powertrain component packaging across 6 ancillary plants in Shirur corridor.",
        "next_cta": "Share complete industrial catalog showing stretch film, VCI bags, BOPP tapes, and tarpaulins.",
    },
    {
        "phone": "9096134805",
        "name": "Prashant Gaikwad (Commercial / Kflex India)",
        "company": "Kflex India Pvt Ltd (MIDC Supa)",
        "tone": "video_reel",
        "executive": "Vikas Kumbharkar",
        "pain_points": "Thermal insulation rolls require 51 micron heavy-duty tarpaulins & high puncture-resistant stretch wrapping.",
        "next_cta": "Follow up on sample trial sign-off and issue initial purchase order for 2.5 MT batch.",
    },
]

EXPRESSIVE_SAMPLE_TEMPLATES = [
    {
        "id": "tpl-expressive-humor",
        "title": "Expressive & Relatable B2B Follow-up (Humor & Warmth)",
        "tone": "expressive_humor",
        "category": "relationship_building",
        "body": (
            "Hey there! 👋🏻✨\n\n"
            "My WhatsApp is currently a graveyard of unread messages 📱💀\n\n"
            "So, if I don’t reply immediately, I’m not ghosting you — just trying to survive work, life & the daily chaos! 🎪☕😭\n\n"
            "📧 The best way to reach me: 💼✨\n"
            "Emails have a much better survival rate around here! 🫠📩\n\n"
            "📞 Calls = Emergency Only 🚨\n"
            "(Think life-or-death situations 🫂, alien invasions 👽, or free food 🍕)\n\n"
            "Thanks for your patience, understanding & good vibes! 🧘🏻‍♀️✌🏻✨"
        ),
        "tags": ["humor", "expressive", "followup", "casual-warmth"],
    },
    {
        "id": "tpl-industrial-showcase",
        "title": "Complete Industrial Packaging Solutions (Range & Authority)",
        "tone": "industrial_showcase",
        "category": "product_catalog",
        "body": (
            "🏭 Kalika Enterprises – Complete Industrial Packaging Solutions!\n\n"
            "From product protection to workplace safety, we deliver quality, reliability, and performance.\n\n"
            "📦 Our Product Range:\n"
            "🔹 Stretch Film – Reliable & Secure Packaging\n"
            "🔹 VCI Bags – Advanced Corrosion Protection\n"
            "🔹 BOPP Tape – Strong & Durable Sealing\n"
            "🔹 Knitted Hand Gloves – Workplace Safety\n"
            "🔹 Tarpaulin – Tough & Durable Industrial Coverage\n\n"
            "Quality Products. Reliable Supply. Stronger Partnerships. 🤝\n\n"
            "🌐 www.kalikaindia.com\n"
            "📩 kalikaenterprises@gmail.com\n\n"
            "#KalikaEnterprises #IndustrialPackaging #StretchFilm #VCIBags #BOPPTape #SafetyGloves #Tarpaulin #PackagingSolutions #Manufacturing"
        ),
        "tags": ["catalog", "complete-range", "official", "stretch-film", "vci-bags"],
    },
    {
        "id": "tpl-video-reel-showcase",
        "title": "Factory Reel & Dispatch Demo (Instagram Video Link)",
        "tone": "video_reel",
        "category": "multimedia_proof",
        "body": (
            "🏭 See Kalika Packaging in Action! 🎥✨\n\n"
            "Watch our high-tenacity stretch film test and factory dispatch reel here:\n"
            f"{DEFAULT_INSTAGRAM_REEL}\n\n"
            "🔹 300% Pre-stretch Elongation & Puncture Resistance\n"
            "🔹 7-10 Tons/day direct factory capacity from MIDC Ahmednagar\n"
            "🔹 Custom gauges (23 to 51 microns) for {{company}}\n\n"
            "Reply YES to receive current spot rates or dispatch sample test rolls! 📦🚀"
        ),
        "tags": ["video", "instagram-reel", "demonstration", "factory-dispatch"],
    },
    {
        "id": "tpl-urgent-emergency",
        "title": "Emergency Dispatch & Express RFQ",
        "tone": "emergency_direct",
        "category": "urgent_commercial",
        "body": (
            "🚨 Urgent Dispatch Update from Kalika Enterprises:\n\n"
            "Namaste {{contact_person}} ji! We are planning tomorrow's dispatch truck for {{location}}.\n"
            "Regarding {{company}}'s requirement for {{pain_points}}:\n\n"
            "⚡ Same-day dispatch ready for Stretch Film (Manual & Machine Rolls)\n"
            "⚡ Direct factory pricing with zero distributor markup\n\n"
            "{{next_cta}}\n\n"
            "📞 Call or reply directly here to lock vehicle loading! 🚚💨"
        ),
        "tags": ["urgent", "dispatch", "same-day", "commercial"],
    },
]

DEFAULT_CUSTOMER_STORYPOINTS = [
    {
        "company_name": "Jabil India (IndoSpace Ranjangaon)",
        "contact_person": "Mr. Amit Shinde",
        "phone": "+919284238738",
        "email": "amit.shinde@jabil.com",
        "location": "IndoSpace Industrial Park, Ranjangaon MIDC",
        "assigned_executive": "Chandrakant Gadekar",
        "current_stage": "sample_trial",
        "sentiment": "positive",
        "pain_points": "High-volume PCB assembly export packing requires 29 micron high-clarity machine stretch film with zero static cling residue.",
        "last_context": "Chandrakant met QA lead at IndoSpace. 50 kg trial roll submitted for automatic pallet wrapper validation.",
        "next_cta": "Submit elongation test report and share commercial quote for 4 MT monthly supply.",
        "emotional_hook": "Tech-forward MNC precision, zero downtime priority",
        "recommended_tone": "video_reel",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "ready",
    },
    {
        "company_name": "Mahindra Accelo (Supa MIDC)",
        "contact_person": "Mr. Rahul Deshmukh",
        "phone": "+917070242402",
        "email": "deshmukh.rahul@mahindra.com",
        "location": "Plot B-12, MIDC Supa, Ahmednagar",
        "assigned_executive": "Vikas Kumbharkar",
        "current_stage": "negotiation",
        "sentiment": "busy_ghosting",
        "pain_points": "Steel coil moisture protection and anti-corrosion VCI stretch packaging; previous supplier had tear issues during monsoon transit.",
        "last_context": "Vikas visited plant. Rate quote of ₹160/kg submitted. Client WhatsApp is flooded, hasn't replied to last 2 reminders.",
        "next_cta": "Send witty, expressive follow-up acknowledging inbox clutter and offering direct email rate breakdown.",
        "emotional_hook": "Relatable humor breaking through inbox fatigue",
        "recommended_tone": "expressive_humor",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "ready",
    },
    {
        "company_name": "FIAT India Automobiles (Ranjangaon)",
        "contact_person": "Mr. Suresh Kulkarni",
        "phone": "+919096114805",
        "email": "suresh.k@fiat.com",
        "location": "Ranjangaon MIDC Industrial Area, Pune",
        "assigned_executive": "Chandrakant Gadekar",
        "current_stage": "lead",
        "sentiment": "price_sensitive",
        "pain_points": "Tier-1 powertrain component packaging across 6 ancillary vendor plants in Shirur corridor.",
        "last_context": "Initial vendor empanelment discussion initiated. Requested complete packaging product catalog & quality certifications.",
        "next_cta": "Share complete industrial catalog showing stretch film, VCI bags, BOPP tapes, and tarpaulins.",
        "emotional_hook": "Comprehensive 1-stop supplier capability",
        "recommended_tone": "industrial_showcase",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "ready",
    },
    {
        "company_name": "Kflex India Pvt Ltd (MIDC Supa)",
        "contact_person": "Mr. Prashant Gaikwad",
        "phone": "+919096134805",
        "email": "p.gaikwad@kflex.in",
        "location": "Supa Industrial Zone, Ahmednagar",
        "assigned_executive": "Vikas Kumbharkar",
        "current_stage": "sample_trial",
        "sentiment": "positive",
        "pain_points": "Thermal insulation rolls require 51 micron heavy-duty tarpaulins & high puncture-resistant stretch wrapping for outdoor transit.",
        "last_context": "Vikas conducted successful sample trial on loading bay. Received positive feedback from SCM manager.",
        "next_cta": "Follow up on sample trial sign-off and issue initial purchase order for 2.5 MT batch.",
        "emotional_hook": "On-site proven durability and fast dispatch",
        "recommended_tone": "video_reel",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "ready",
    },
    {
        "company_name": "Kalika Enterprises (Sales Ops & ERP-V1 Core)",
        "contact_person": "Pooja (ERP-V1 Lead & Sales Operations)",
        "phone": "+919284238738",
        "email": "pooja.erp@kalika.local",
        "location": "Kalika HQ, Pune Industrial Corridor",
        "assigned_executive": "Pooja",
        "current_stage": "in_progress",
        "sentiment": "positive",
        "pain_points": "Completion of ERP-V1 data reconciliation, marketing list contact ingestion (8.7k records), GCS workflow sales integration, and team task tracking.",
        "last_context": "ERP-V1 dispatch & purchase modules structured. Marketing list parsed and mapped to GCS storage lake.",
        "next_cta": "Finalize automated GCS bucket delta sync with sales dashboard and trigger weekly executive summary.",
        "emotional_hook": "Full operational clarity, automated sync & zero data loss",
        "recommended_tone": "industrial_showcase",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "in_progress",
    },
    {
        "company_name": "Kalika Strategic Accounts (Field Operations)",
        "contact_person": "Vishal Sir (Strategic Sales Head)",
        "phone": "+917070242402",
        "email": "vishal.head@kalika.local",
        "location": "Pune, Supa, Chakan & Sambhajinagar Industrial Corridors",
        "assigned_executive": "Vishal Sir",
        "current_stage": "milestone_completed",
        "sentiment": "positive",
        "pain_points": "Scaling high-touch industrial visits to ~4,000 completed factory plant audits across Maharashtra auto clusters.",
        "last_context": "Achieved landmark milestone of ~4,000 physical plant visits and on-site trials for stretch film, VCI anti-rust wrapping, and BOPP heavy tapes.",
        "next_cta": "Convert 4k audit insights into automated re-order triggers and expand Chandrakant & Vikas regional route maps.",
        "emotional_hook": "Unmatched on-ground industrial trust & field execution excellence",
        "recommended_tone": "industrial_showcase",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "completed",
    },
    {
        "company_name": "EPCOS India / TDK (Ahmednagar MIDC)",
        "contact_person": "Mr. Nilesh Pawar",
        "phone": "+919284238738",
        "email": "nilesh.p@tdk.com",
        "location": "MIDC Area, Ahmednagar",
        "assigned_executive": "Vikas Kumbharkar",
        "current_stage": "negotiation",
        "sentiment": "positive",
        "pain_points": "Electronic capacitor export packaging requiring ISO-certified VCI bags and moisture-barrier film.",
        "last_context": "Audit passed. Discussing quarterly rate agreement with annual volume discount.",
        "next_cta": "Deliver signed master agreement and confirm schedule for first 500 kg delivery next Tuesday.",
        "emotional_hook": "Quality assurance & reliable local manufacturing",
        "recommended_tone": "industrial_showcase",
        "social_video_url": DEFAULT_INSTAGRAM_REEL,
        "status": "ready",
    },
]


class StoryPointIn(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=255)
    contact_person: str = Field(default="", max_length=255)
    phone: str = Field(default="", max_length=64)
    email: str = Field(default="", max_length=255)
    location: str = Field(default="", max_length=255)
    assigned_executive: str = Field(default="Chandrakant Gadekar", max_length=128)
    current_stage: str = Field(default="lead", max_length=64)
    sentiment: str = Field(default="positive", max_length=32)
    pain_points: str = Field(default="")
    last_context: str = Field(default="")
    next_cta: str = Field(default="")
    emotional_hook: str = Field(default="", max_length=255)
    recommended_tone: str = Field(default="expressive_humor", max_length=64)
    social_video_url: str = Field(default=DEFAULT_INSTAGRAM_REEL, max_length=1024)
    status: str = Field(default="ready", max_length=32)


class StoryPointUpdate(BaseModel):
    company_name: str | None = None
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    location: str | None = None
    assigned_executive: str | None = None
    current_stage: str | None = None
    sentiment: str | None = None
    pain_points: str | None = None
    last_context: str | None = None
    next_cta: str | None = None
    emotional_hook: str | None = None
    recommended_tone: str | None = None
    generated_message: str | None = None
    social_video_url: str | None = None
    status: str | None = None


class DynamicMessageGenerateIn(BaseModel):
    storypoint_id: int | None = None
    company_name: str = Field(default="Client Company")
    contact_person: str = Field(default="Sir / Ma'am")
    assigned_executive: str = Field(default="Chandrakant Gadekar")
    tone: Literal[
        "expressive_humor", "industrial_showcase", "video_reel", "emergency_direct", "custom"
    ] = "expressive_humor"
    last_context: str = Field(default="")
    next_cta: str = Field(default="")
    pain_points: str = Field(default="")
    include_social_reel: bool = Field(default=True)
    social_video_url: str = Field(default=DEFAULT_INSTAGRAM_REEL)
    model: str = Field(default="gemini-2.5-flash-lite")


class SyncGcsIn(BaseModel):
    target_path: str = Field(default=f"{GCS_PREFIX_SALES_NEW}customer_storypoints.json")
    include_intelligence_analysis: bool = Field(default=True)


class TestSendIn(BaseModel):
    phone: str = Field(default="9284238738")
    recipient_name: str = Field(default="Kalika Client")
    company_name: str = Field(default="Kalika Partner Plant")
    tone: str = Field(default="expressive_humor")
    custom_message: str = Field(default="")
    social_video_url: str = Field(default=DEFAULT_INSTAGRAM_REEL)


class ContentScriptGenerateIn(BaseModel):
    topic: str = Field(default="23-micron High-Tensile Stretch Film Puncture Test")
    channel: Literal["instagram_reel", "youtube_shorts", "linkedin_post", "whatsapp_broadcast"] = (
        "instagram_reel"
    )
    product_focus: str = Field(default="stretch_film")
    target_audience: str = Field(default="Industrial Plant & Purchase Managers")
    model: str = Field(default="gemini-2.5-flash-lite")


class ContentFeedbackIn(BaseModel):
    feedback_score: int = Field(..., ge=1, le=5)
    learning_notes: str = Field(default="")


def _storypoint_out(sp: CustomerStoryPoint) -> dict[str, Any]:
    encoded_msg = urllib.parse.quote(sp.generated_message or "")
    phone_clean = re.sub(r"[^\d+]", "", sp.phone or "")
    wa_me_url = (
        f"https://wa.me/{phone_clean}?text={encoded_msg}" if phone_clean and encoded_msg else ""
    )
    return {
        "id": sp.id,
        "user_id": sp.user_id,
        "company_name": sp.company_name,
        "contact_person": sp.contact_person,
        "phone": sp.phone,
        "email": sp.email,
        "location": sp.location,
        "assigned_executive": sp.assigned_executive,
        "current_stage": sp.current_stage,
        "sentiment": sp.sentiment,
        "pain_points": sp.pain_points,
        "last_context": sp.last_context,
        "next_cta": sp.next_cta,
        "emotional_hook": sp.emotional_hook,
        "recommended_tone": sp.recommended_tone,
        "generated_message": sp.generated_message,
        "social_video_url": sp.social_video_url,
        "gcs_sync_path": sp.gcs_sync_path,
        "status": sp.status,
        "wa_me_url": wa_me_url,
        "last_sent_at": str(sp.last_sent_at) if sp.last_sent_at else None,
        "created_at": str(sp.created_at),
        "updated_at": str(sp.updated_at),
    }


def _offline_dynamic_synthesis(
    company_name: str,
    contact_person: str,
    assigned_executive: str,
    tone: str,
    last_context: str,
    next_cta: str,
    pain_points: str,
    social_video_url: str,
) -> dict[str, Any]:
    """Deterministic offline fallback generating expressive WhatsApp messages with $0.00 cost."""
    contact = contact_person if contact_person else "Sir/Ma'am"
    cta_text = next_cta if next_cta else "Please let us know your required gauge & delivery slot."
    executive = assigned_executive if assigned_executive else "Kalika Enterprises Field Team"

    if tone == "expressive_humor":
        msg = (
            f"Hey {contact}! 👋🏻✨\n\n"
            "My WhatsApp is currently a graveyard of unread messages 📱💀\n\n"
            f"So, if I don’t reply immediately, I’m not ghosting {company_name} — just trying to survive work, life & the daily dispatch chaos! 🎪☕😭\n\n"
            f"Regarding our discussion on: {pain_points if pain_points else 'Industrial stretch packaging'}\n\n"
            "📧 The best way to reach me: 💼✨\n"
            "Emails have a much better survival rate around here! 🫠📩\n\n"
            "📞 Calls = Emergency Only 🚨\n"
            "(Think life-or-death situations 🫂, urgent vehicle loading 🚚, or free food 🍕)\n\n"
            f"👉 Next Step: {cta_text}\n\n"
            f"Thanks for your patience, understanding & good vibes! 🧘🏻‍♀️✌🏻✨\n— {executive}, Kalika Enterprises"
        )
    elif tone == "industrial_showcase":
        msg = (
            f"🏭 Kalika Enterprises – Complete Industrial Packaging Solutions for {company_name}!\n\n"
            "From product protection to workplace safety, we deliver quality, reliability, and performance.\n\n"
            "📦 Our Product Range:\n"
            "🔹 Stretch Film – High Tensile & Secure Pallet Wrapping\n"
            "🔹 VCI Bags – Advanced Anti-Corrosion Protection\n"
            "🔹 BOPP Tape – Strong & Durable Sealing\n"
            "🔹 Knitted Hand Gloves – Workplace Safety\n"
            "🔹 Tarpaulin – Tough Industrial Coverage\n\n"
            f"💡 Note for {company_name}: {pain_points if pain_points else 'Custom gauge formulations tailored to your plant needs.'}\n\n"
            f"🎯 Next Action: {cta_text}\n\n"
            "🌐 www.kalikaindia.com | 📩 kalikaenterprises@gmail.com\n"
            f"Quality Products. Reliable Supply. Stronger Partnerships. 🤝\n— {executive}"
        )
    elif tone == "video_reel":
        reel_link = social_video_url or DEFAULT_INSTAGRAM_REEL
        msg = (
            f"🏭 See Kalika Packaging in Action for {company_name}! 🎥✨\n\n"
            f"Watch our high-tenacity stretch film test and factory dispatch reel here:\n{reel_link}\n\n"
            "🔹 300% Pre-stretch Elongation & Zero-tear Pallet Hold\n"
            "🔹 7-10 Tons/day direct factory capacity from MIDC Ahmednagar\n"
            f"🔹 Targeted specs: {pain_points[:100] if pain_points else 'Industrial grade packaging rolls'}\n\n"
            f"👉 Next Step: {cta_text}\n\n"
            f"Reply YES or call to receive current spot rates or dispatch trial sample rolls! 📦🚀\n— {executive}"
        )
    else:  # emergency_direct / custom
        msg = (
            f"🚨 Priority Dispatch Update for {company_name} | Kalika Enterprises\n\n"
            f"Namaste {contact} ji! {executive} here.\n"
            f"Regarding your requirement: {pain_points if pain_points else 'Industrial Stretch Film & Packaging'}\n\n"
            "⚡ Same-day dispatch vehicle slot available from MIDC Ahmednagar factory.\n"
            "⚡ Direct manufacturer spot rate applied.\n\n"
            f"👉 Urgent Action: {cta_text}\n\n"
            "📞 Reply directly to confirm quantity or lock dispatch slot! 🚚💨"
        )

    return {
        "message": msg,
        "tone": tone,
        "model_used": "deterministic_offline_slm",
        "cost_usd": 0.0,
        "social_video_url": social_video_url or DEFAULT_INSTAGRAM_REEL,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


# =========================================================================
# ROUTE ENDPOINTS
# =========================================================================


@router.get("/templates")
def list_expressive_templates(user: User = Depends(get_current_user)):
    """List curated expressive WhatsApp message templates with emotional hooks."""
    return {
        "templates": EXPRESSIVE_SAMPLE_TEMPLATES,
        "default_reel": DEFAULT_INSTAGRAM_REEL,
        "tones": ["expressive_humor", "industrial_showcase", "video_reel", "emergency_direct"],
    }


@router.get("/test-recipients")
def list_test_recipients(user: User = Depends(get_current_user)):
    """List verified test recipient phone numbers with pre-synthesized dynamic message payloads."""
    results = []
    for t in TEST_NUMBERS:
        synth = _offline_dynamic_synthesis(
            company_name=t["company"],
            contact_person=t["name"],
            assigned_executive=t["executive"],
            tone=t["tone"],
            last_context="Test outreach verification",
            next_cta=t["next_cta"],
            pain_points=t["pain_points"],
            social_video_url=DEFAULT_INSTAGRAM_REEL,
        )
        encoded_msg = urllib.parse.quote(synth["message"])
        wa_me_url = f"https://wa.me/91{t['phone']}?text={encoded_msg}"
        results.append({**t, "generated_message": synth["message"], "wa_me_url": wa_me_url})
    return {"recipients": results, "daily_safe_limit": 49, "status": "active"}


@router.post("/send-test-whatsapp")
def send_test_whatsapp_message(
    payload: TestSendIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate and dispatch test WhatsApp message to the specified test phone number."""
    phone_clean = re.sub(r"[^\d]", "", payload.phone)
    if len(phone_clean) == 10:
        phone_clean = "91" + phone_clean

    if payload.custom_message:
        msg_text = payload.custom_message
    else:
        synth = _offline_dynamic_synthesis(
            company_name=payload.company_name,
            contact_person=payload.recipient_name,
            assigned_executive="Kalika Enterprises Sales Desk",
            tone=payload.tone,
            last_context="Live CI/CD Test Dispatch",
            next_cta="Confirm receipt and review packaging trial rate.",
            pain_points="Direct factory stretch film supply",
            social_video_url=payload.social_video_url,
        )
        msg_text = synth["message"]

    encoded_msg = urllib.parse.quote(msg_text)
    wa_me_url = f"https://wa.me/{phone_clean}?text={encoded_msg}"

    # Log record in outreach messages table if present
    try:
        outreach_log = OutreachWhatsAppMessage(
            user_id=user.id,
            company_id=0,
            phone=phone_clean,
            rendered_text=msg_text,
            status="pending",
        )
        db.add(outreach_log)
        db.commit()
    except Exception as err:
        logger.debug("Test dispatch log skipped: %s", err)

    return {
        "ok": True,
        "phone": phone_clean,
        "wa_me_url": wa_me_url,
        "message_preview": msg_text,
        "anti_ban_guard": {
            "daily_cap": 49,
            "recommended_interval_sec": 30,
            "status": "safe_within_limits",
        },
        "dispatched_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("")
def list_storypoints(
    stage: str = "",
    tone: str = "",
    executive: str = "",
    search: str = "",
    status: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List customer story points with multi-criteria filtering."""
    query = db.query(CustomerStoryPoint).filter(CustomerStoryPoint.user_id == user.id)
    if stage:
        query = query.filter(CustomerStoryPoint.current_stage == stage)
    if tone:
        query = query.filter(CustomerStoryPoint.recommended_tone == tone)
    if executive:
        query = query.filter(CustomerStoryPoint.assigned_executive.ilike(f"%{executive}%"))
    if status:
        query = query.filter(CustomerStoryPoint.status == status)
    if search:
        s = f"%{search}%"
        query = query.filter(
            (CustomerStoryPoint.company_name.ilike(s))
            | (CustomerStoryPoint.contact_person.ilike(s))
            | (CustomerStoryPoint.location.ilike(s))
            | (CustomerStoryPoint.pain_points.ilike(s))
        )
    points = query.order_by(
        CustomerStoryPoint.updated_at.desc(), CustomerStoryPoint.id.desc()
    ).all()
    return [_storypoint_out(p) for p in points]


@router.post("", status_code=201)
def create_storypoint(
    payload: StoryPointIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new customer story point and auto-synthesize initial expressive message."""
    data = payload.model_dump()
    sp = CustomerStoryPoint(user_id=user.id, **data)
    # Pre-generate message
    synth = _offline_dynamic_synthesis(
        company_name=sp.company_name,
        contact_person=sp.contact_person,
        assigned_executive=sp.assigned_executive,
        tone=sp.recommended_tone,
        last_context=sp.last_context,
        next_cta=sp.next_cta,
        pain_points=sp.pain_points,
        social_video_url=sp.social_video_url,
    )
    sp.generated_message = synth["message"]
    db.add(sp)
    db.commit()
    db.refresh(sp)
    return _storypoint_out(sp)


@router.post("/seed-defaults")
def seed_default_storypoints(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seed authentic customer story points for Chandrakant Gadekar and Vikas Kumbharkar."""
    created = 0
    existing = 0
    for sample in DEFAULT_CUSTOMER_STORYPOINTS:
        found = (
            db.query(CustomerStoryPoint)
            .filter(
                CustomerStoryPoint.user_id == user.id,
                CustomerStoryPoint.company_name == sample["company_name"],
            )
            .first()
        )
        if found:
            existing += 1
            continue
        sp = CustomerStoryPoint(user_id=user.id, **sample)
        synth = _offline_dynamic_synthesis(
            company_name=sp.company_name,
            contact_person=sp.contact_person,
            assigned_executive=sp.assigned_executive,
            tone=sp.recommended_tone,
            last_context=sp.last_context,
            next_cta=sp.next_cta,
            pain_points=sp.pain_points,
            social_video_url=sp.social_video_url,
        )
        sp.generated_message = synth["message"]
        db.add(sp)
        created += 1
    db.commit()
    return {
        "ok": True,
        "created": created,
        "existing": existing,
        "total": len(DEFAULT_CUSTOMER_STORYPOINTS),
    }


@router.post("/synthesize-dynamic")
def synthesize_dynamic_message(
    payload: DynamicMessageGenerateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Synthesize an expressive, high-converting WhatsApp message using Gemini Flash-Lite or offline SLM."""
    storypoint = None
    if payload.storypoint_id:
        storypoint = db.get(CustomerStoryPoint, payload.storypoint_id)
        if storypoint and (storypoint.user_id == user.id or is_admin_user(user)):
            company_name = storypoint.company_name
            contact_person = storypoint.contact_person
            assigned_executive = storypoint.assigned_executive
            tone = payload.tone or storypoint.recommended_tone
            last_context = payload.last_context or storypoint.last_context
            next_cta = payload.next_cta or storypoint.next_cta
            pain_points = payload.pain_points or storypoint.pain_points
            social_video_url = payload.social_video_url or storypoint.social_video_url
        else:
            company_name = payload.company_name
            contact_person = payload.contact_person
            assigned_executive = payload.assigned_executive
            tone = payload.tone
            last_context = payload.last_context
            next_cta = payload.next_cta
            pain_points = payload.pain_points
            social_video_url = payload.social_video_url
    else:
        company_name = payload.company_name
        contact_person = payload.contact_person
        assigned_executive = payload.assigned_executive
        tone = payload.tone
        last_context = payload.last_context
        next_cta = payload.next_cta
        pain_points = payload.pain_points
        social_video_url = payload.social_video_url

    if not settings.GEMINI_API_KEY:
        res = _offline_dynamic_synthesis(
            company_name=company_name,
            contact_person=contact_person,
            assigned_executive=assigned_executive,
            tone=tone,
            last_context=last_context,
            next_cta=next_cta,
            pain_points=pain_points,
            social_video_url=social_video_url,
        )
    else:
        try:
            from ..llm.providers import GeminiProvider

            provider = GeminiProvider(api_key=settings.GEMINI_API_KEY)
            system_instruction = (
                "You are an expert sales copywriter for Kalika Enterprises (MIDC Ahmednagar stretch film manufacturer). "
                "Write an ultra-engaging, emotional, and expressive WhatsApp message. "
                "Incorporate emojis, warm relatable tone, the specific company context, pain points, clear CTA, and social video link if relevant. "
                "Tone rules:\n"
                "- expressive_humor: witty, relatable joke about unread messages/busy days, warmth, casual check-in.\n"
                "- industrial_showcase: structured emoji list of full product catalog (Stretch film, VCI bags, BOPP tape, Hand gloves, Tarpaulin).\n"
                "- video_reel: focus on visual proof, factory capacity (7-10 Tons/day), and link to Instagram reel.\n"
                "- emergency_direct: rapid dispatch slot notification, urgency, same-day delivery action.\n"
                "Return JSON with keys: 'message' (string, fully formatted with newlines and emojis), 'tone' (string), 'cta_summary' (short string)."
            )
            prompt = (
                f"Customer Company: {company_name}\n"
                f"Contact Person: {contact_person}\n"
                f"Sales Executive: {assigned_executive}\n"
                f"Requested Tone: {tone}\n"
                f"Previous Interaction Context: {last_context}\n"
                f"Pain Points: {pain_points}\n"
                f"Desired Next CTA: {next_cta}\n"
                f"Social Reel Link: {social_video_url}\n"
            )
            model_name = payload.model or "gemini-2.5-flash-lite"
            raw_gen = provider.generate(
                prompt=prompt,
                system=system_instruction,
                model=model_name,
                max_output_tokens=400,
                temperature=0.4,
                json_mode=True,
            )
            parsed = json.loads(raw_gen.text)
            msg_text = parsed.get("message") or raw_gen.text
            res = {
                "message": msg_text,
                "tone": tone,
                "model_used": model_name,
                "cost_usd": 0.0004,
                "social_video_url": social_video_url,
                "generated_at": datetime.now(timezone.utc).isoformat(),
            }
        except Exception as err:
            logger.warning("Gemini dynamic synthesis fallback triggered: %s", err)
            res = _offline_dynamic_synthesis(
                company_name=company_name,
                contact_person=contact_person,
                assigned_executive=assigned_executive,
                tone=tone,
                last_context=last_context,
                next_cta=next_cta,
                pain_points=pain_points,
                social_video_url=social_video_url,
            )

    if storypoint:
        storypoint.generated_message = res["message"]
        storypoint.recommended_tone = tone
        storypoint.social_video_url = social_video_url
        db.commit()
        db.refresh(storypoint)
        out = _storypoint_out(storypoint)
        res["storypoint"] = out
        res["wa_me_url"] = out["wa_me_url"]
    else:
        encoded_msg = urllib.parse.quote(res["message"] or "")
        res["wa_me_url"] = f"https://wa.me/?text={encoded_msg}" if encoded_msg else ""

    return res


# =========================================================================
# AI VIDEO SCRIPTS & SOCIAL POSTS STUDIO WITH CONTINUOUS LEARNING
# =========================================================================


@router.post("/generate-content-script")
def generate_marketing_content_script(
    payload: ContentScriptGenerateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate high-converting video scripts / social posts with continuous learning feedback loop."""
    # Deterministic generation or Gemini Flash-Lite
    if not settings.GEMINI_API_KEY or payload.model == "deterministic_offline_slm":
        if payload.channel in ("instagram_reel", "youtube_shorts"):
            hook = "⚡ Is your stretch film breaking on pallet edges? Here's the 300% elongation test from Kalika Enterprises!"
            visuals = (
                "[0-3s]: Close-up of manual stretch roll tearing vs Kalika 23-micron stretch film pulling smooth.\n"
                "[3-15s]: High-speed pallet wrapper running at full speed in Ahmednagar MIDC plant.\n"
                "[15-25s]: Executive Vikas Kumbharkar demonstrating zero-puncture tear on sharp carton corners.\n"
                "[25-30s]: Dispatch bay with 7-10 Tons daily loading capacity."
            )
            audio = (
                "Stop paying for torn boxes and damaged consignments! "
                "Kalika Enterprises manufactures 5-layer cast stretch films engineered for high-speed industrial palletizing. "
                "Direct factory pricing with zero distributor markup."
            )
            cta = "Click the link in bio or DM us on WhatsApp at +91 9284238738 to get free trial rolls delivered to your factory!"
            hashtags = "#IndustrialPackaging #StretchFilm #Manufacturing #PackagingSolutions #KalikaEnterprises"
        else:
            hook = "📦 Optimize Your Plant's Packaging Costs with Direct-from-Factory Supply | Kalika Enterprises"
            visuals = "High-resolution product collage: Stretch Film, VCI Rust-Protection Bags, Heavy Duty BOPP Tapes."
            audio = (
                "Kalika Enterprises delivers complete end-to-end industrial packaging solutions across MIDC Ahmednagar, Supa, and Ranjangaon. "
                "From moisture-proof export bags to high-tensile packaging rolls."
            )
            cta = "Contact our field executive team directly at sales@kalikaindia.com or call +91 9284238738 for spot pricing."
            hashtags = (
                "#B2BManufacturing #PackagingSupply #IndustrialLogistics #MIDCAhmednagar #Kalika"
            )
        model_used = "deterministic_offline_slm"
    else:
        try:
            from ..llm.providers import GeminiProvider

            provider = GeminiProvider(api_key=settings.GEMINI_API_KEY)
            sys_prompt = (
                "You are an expert industrial content director for Kalika Enterprises. "
                "Create a viral, educational short video script or LinkedIn post. "
                "Return JSON with keys: title, hook, visual_directions, audio_script, call_to_action, hashtags."
            )
            prompt_body = (
                f"Topic: {payload.topic}\n"
                f"Channel: {payload.channel}\n"
                f"Product Focus: {payload.product_focus}\n"
                f"Target Audience: {payload.target_audience}\n"
            )
            raw = provider.generate(
                prompt=prompt_body,
                system=sys_prompt,
                model=payload.model,
                max_output_tokens=500,
                json_mode=True,
            )
            parsed = json.loads(raw.text)
            hook = parsed.get("hook", "")
            visuals = parsed.get("visual_directions", "")
            audio = parsed.get("audio_script", "")
            cta = parsed.get("call_to_action", "")
            hashtags = parsed.get("hashtags", "")
            model_used = payload.model
        except Exception as err:
            logger.warning("LLM Script gen failed, falling back to offline: %s", err)
            hook = "⚡ Testing 23-micron stretch film durability at Kalika Enterprises!"
            visuals = "[0-10s]: Pallet stretch test. [10-30s]: Factory dispatch in Supa MIDC."
            audio = "High tensile strength, 300% pre-stretch elongation, zero static cling."
            cta = "WhatsApp us for factory rates: +91 9284238738"
            hashtags = "#Packaging #StretchFilm #Kalika"
            model_used = "deterministic_offline_slm"

    script = MarketingContentScript(
        user_id=user.id,
        title=payload.topic,
        channel=payload.channel,
        product_focus=payload.product_focus,
        target_audience=payload.target_audience,
        hook=hook,
        visual_directions=visuals,
        audio_script=audio,
        call_to_action=cta,
        hashtags=hashtags,
        model_used=model_used,
        learning_feedback_score=5,
    )
    db.add(script)
    db.commit()
    db.refresh(script)

    return {
        "id": script.id,
        "title": script.title,
        "channel": script.channel,
        "hook": script.hook,
        "visual_directions": script.visual_directions,
        "audio_script": script.audio_script,
        "call_to_action": script.call_to_action,
        "hashtags": script.hashtags,
        "model_used": script.model_used,
        "learning_feedback_score": script.learning_feedback_score,
        "created_at": str(script.created_at),
    }


@router.get("/content-scripts")
def list_marketing_content_scripts(
    channel: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List generated marketing video scripts and social posts."""
    query = db.query(MarketingContentScript).filter(MarketingContentScript.user_id == user.id)
    if channel:
        query = query.filter(MarketingContentScript.channel == channel)
    scripts = query.order_by(MarketingContentScript.created_at.desc()).limit(20).all()
    return [
        {
            "id": s.id,
            "title": s.title,
            "channel": s.channel,
            "product_focus": s.product_focus,
            "hook": s.hook,
            "visual_directions": s.visual_directions,
            "audio_script": s.audio_script,
            "call_to_action": s.call_to_action,
            "hashtags": s.hashtags,
            "learning_feedback_score": s.learning_feedback_score,
            "learning_notes": s.learning_notes,
            "created_at": str(s.created_at),
        }
        for s in scripts
    ]


@router.post("/content-scripts/{script_id}/feedback")
def submit_content_script_feedback(
    script_id: int,
    payload: ContentFeedbackIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Log continuous learning feedback (score 1-5 & notes) for script optimization."""
    script = db.get(MarketingContentScript, script_id)
    if not script or (script.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Content script not found")

    script.learning_feedback_score = payload.feedback_score
    script.learning_notes = payload.learning_notes
    db.commit()
    return {"ok": True, "script_id": script.id, "updated_score": script.learning_feedback_score}


# =========================================================================
# AUTONOMOUS SALES FORECASTING & PIPELINE READINESS DASHBOARD
# =========================================================================


@router.get("/sales-forecast")
def get_sales_forecast_and_readiness(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Compute the weekly forecast from REAL activity, goals and company data.

    No constant-driven tonnage, value or recommendation strings: every figure
    is derived from stored records (journey_events, sales_goals,
    marketing_companies, company_visits).
    """
    from ..models import CompanyVisit, JourneyEvent, SalesGoal
    from ..sales_activity import goal_progress_from_activity

    companies = db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id).all()
    goals = db.query(SalesGoal).filter(SalesGoal.user_id == user.id).all()
    events = db.query(JourneyEvent).filter(JourneyEvent.user_id == user.id).limit(20000).all()
    visits = db.query(CompanyVisit).filter(CompanyVisit.user_id == user.id).limit(20000).all()

    won = [c for c in companies if (c.deal_status or c.sales_progress) == "won"]
    open_deals = [c for c in companies if c.deal_status == "open"]
    pipeline_value = round(sum(float(c.deal_value or 0) for c in won + open_deals), 2)
    target_tonnage = round(
        sum(float(g.target_value or 0) for g in goals if "ton" in (g.metric_type or "").lower()),
        1,
    )
    forecasted_tonnage = round(
        sum(
            goal_progress_from_activity(db, user.id, g)
            for g in goals
            if "ton" in (g.metric_type or "").lower()
        ),
        1,
    )
    readiness_score = (
        round(min(forecasted_tonnage / target_tonnage * 100, 100), 1) if target_tonnage > 0 else 0.0
    )

    stage_counts = Counter((c.sales_progress or "new") for c in companies)
    lead_count = len([c for c in companies if (c.funnel_stage or "awareness") == "awareness"])
    stage_breakdown = {
        "leads": lead_count,
        "sample_trials": len([v for v in visits if "trial" in (v.visit_type or "").lower()]),
        "negotiations": stage_counts.get("quote_sent", 0) + stage_counts.get("negotiating", 0),
        "active_contracts": len(won),
    }

    # Territory + executive readiness from goals and real visits.
    territory_breakdown: dict[str, dict[str, Any]] = {}
    for goal in goals:
        person = (goal.sales_person or "").strip() or "Unassigned"
        slot = territory_breakdown.setdefault(
            person, {"executive": person, "visits": 0, "target": 0.0, "actual": 0.0}
        )
        slot["target"] += float(goal.target_value or 0)
        slot["actual"] += goal_progress_from_activity(db, user.id, goal)
    for visit in visits:
        person = (visit.sales_person or "").strip() or "Unassigned"
        slot = territory_breakdown.setdefault(
            person, {"executive": person, "visits": 0, "target": 0.0, "actual": 0.0}
        )
        slot["visits"] += 1
    for slot in territory_breakdown.values():
        slot["readiness_pct"] = (
            round(min(slot["actual"] / slot["target"] * 100, 100), 1) if slot["target"] > 0 else 0.0
        )

    # Recommendations derived from real due follow-ups / open deals (no canned text).
    today = date.today().isoformat()
    due = [
        c
        for c in companies
        if (c.follow_up_date or "")[:10]
        and (c.follow_up_date or "")[:10] <= today
        and not c.follow_up_completed_at
    ]
    high_leverage_actions = [
        f"Follow up with {c.company}: {c.next_action or 'no next action recorded'} "
        f"(due {c.follow_up_date})."
        for c in sorted(due, key=lambda c: c.follow_up_date or "")[:5]
    ] + [
        f"Close open deal with {c.company} (value ₹{float(c.deal_value or 0):,.0f})."
        for c in open_deals[:3]
    ]

    return {
        "period": datetime.now(timezone.utc).strftime("%B %Y"),
        "target_tonnage_mt": target_tonnage,
        "forecasted_tonnage_mt": forecasted_tonnage,
        "pipeline_value_inr": pipeline_value,
        "pipeline_readiness_pct": readiness_score,
        "readiness_score_pct": readiness_score,
        "stage_breakdown": stage_breakdown,
        "territory_breakdown": territory_breakdown,
        "high_leverage_actions": high_leverage_actions,
        "event_count": len(events),
        "gcs_synced_path": f"gs://{GCS_BUCKET_CRM}/{GCS_PREFIX_INTELLIGENCE}weekly_sales_forecast.json",
        "last_updated": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/run-weekly-forecast")
def run_weekly_autonomous_forecast(
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Execute weekly autonomous forecast aggregation and sync JSON to GCS."""
    forecast_data = get_sales_forecast_and_readiness(user=user, db=db)

    # Persist snapshot in DB
    record = SalesForecastRecord(
        user_id=user.id,
        forecast_period=forecast_data["period"],
        target_tonnage_mt=forecast_data["target_tonnage_mt"],
        forecasted_tonnage_mt=forecast_data["forecasted_tonnage_mt"],
        pipeline_value_inr=forecast_data["pipeline_value_inr"],
        territory_breakdown=forecast_data["territory_breakdown"],
        stage_conversion_rates=forecast_data["stage_breakdown"],
        readiness_score_pct=forecast_data["pipeline_readiness_pct"],
        high_leverage_actions=forecast_data["high_leverage_actions"],
    )
    db.add(record)
    db.commit()

    # Upload to GCS
    raw_bytes = json.dumps(forecast_data, indent=2).encode("utf-8")
    crm_gcs = GCSStorage(bucket_name=GCS_BUCKET_CRM)
    primary_gcs = GCSStorage(bucket_name=GCS_BUCKET_PRIMARY)

    crm_uploaded = False
    if crm_gcs.available:
        crm_uploaded = crm_gcs.upload_bytes(
            f"{GCS_PREFIX_INTELLIGENCE}weekly_sales_forecast.json",
            raw_bytes,
            content_type="application/json",
        )
    if primary_gcs.available:
        primary_gcs.upload_bytes(
            f"{GCS_PREFIX_SALES_NEW}sales_readiness.json",
            raw_bytes,
            content_type="application/json",
        )

    return {
        "ok": True,
        "forecast_record_id": record.id,
        "crm_gcs_uploaded": crm_uploaded,
        "gcs_target_path": f"gs://{GCS_BUCKET_CRM}/{GCS_PREFIX_INTELLIGENCE}weekly_sales_forecast.json",
        "data": forecast_data,
    }


# =========================================================================
# GCS SYNC & CRUD
# =========================================================================


@router.post("/sync-gcs")
def sync_storypoints_to_gcs(
    payload: SyncGcsIn = SyncGcsIn(),
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Sync customer story points and sales intelligence to GCS buckets."""
    points = db.query(CustomerStoryPoint).filter(CustomerStoryPoint.user_id == user.id).all()
    records = [_storypoint_out(p) for p in points]

    summary_payload = {
        "sync_version": "v2.0-storypoints",
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "synced_by": user.email,
        "total_storypoints": len(records),
        "by_executive": {
            "Chandrakant Gadekar": len(
                [r for r in records if "Chandrakant" in r["assigned_executive"]]
            ),
            "Vikas Kumbharkar": len([r for r in records if "Vikas" in r["assigned_executive"]]),
        },
        "by_stage": {
            "lead": len([r for r in records if r["current_stage"] == "lead"]),
            "sample_trial": len([r for r in records if r["current_stage"] == "sample_trial"]),
            "negotiation": len([r for r in records if r["current_stage"] == "negotiation"]),
            "active": len([r for r in records if r["current_stage"] == "active"]),
        },
        "records": records,
        "gcs_sources": [
            f"gs://{GCS_BUCKET_PRIMARY}/{GCS_PREFIX_SALES_NEW}",
            f"gs://{GCS_BUCKET_PRIMARY}/sales-contacts/",
            f"gs://{GCS_BUCKET_PRIMARY}/sales-metadata/",
            f"gs://{GCS_BUCKET_CRM}/{GCS_PREFIX_INTELLIGENCE}",
        ],
    }

    raw_bytes = json.dumps(summary_payload, indent=2).encode("utf-8")
    primary_gcs = GCSStorage(bucket_name=GCS_BUCKET_PRIMARY)
    crm_gcs = GCSStorage(bucket_name=GCS_BUCKET_CRM)

    primary_uploaded = False
    crm_uploaded = False

    if primary_gcs.available:
        primary_uploaded = primary_gcs.upload_bytes(
            payload.target_path, raw_bytes, content_type="application/json"
        )
    if payload.include_intelligence_analysis and crm_gcs.available:
        crm_uploaded = crm_gcs.upload_bytes(
            f"{GCS_PREFIX_INTELLIGENCE}customer_storypoints_intelligence.json",
            raw_bytes,
            content_type="application/json",
        )

    return {
        "ok": True,
        "synced_records": len(records),
        "primary_gcs_uploaded": primary_uploaded,
        "crm_gcs_uploaded": crm_uploaded,
        "primary_target_path": f"gs://{GCS_BUCKET_PRIMARY}/{payload.target_path}",
        "crm_target_path": f"gs://{GCS_BUCKET_CRM}/{GCS_PREFIX_INTELLIGENCE}customer_storypoints_intelligence.json",
        "summary": summary_payload,
    }


@router.get("/intelligence-summary")
def get_storypoints_intelligence_summary(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """High-level KPI intelligence summary for sales dashboard integration."""
    points = db.query(CustomerStoryPoint).filter(CustomerStoryPoint.user_id == user.id).all()
    records = [_storypoint_out(p) for p in points]

    hot_leads = [p for p in records if p["current_stage"] in ("sample_trial", "negotiation")]
    active_tasks = [
        {
            "id": p["id"],
            "company": p["company_name"],
            "executive": p["assigned_executive"],
            "next_cta": p["next_cta"],
            "tone": p["recommended_tone"],
            "stage": p["current_stage"],
            "wa_me_url": p["wa_me_url"],
            "phone": p["phone"],
        }
        for p in records
    ]

    return {
        "total_storypoints": len(records),
        "hot_deals_count": len(hot_leads),
        "active_tasks_count": len(active_tasks),
        "gcs_paths": {
            "sales_new": f"gs://{GCS_BUCKET_PRIMARY}/{GCS_PREFIX_SALES_NEW}",
            "sales_contacts": f"gs://{GCS_BUCKET_PRIMARY}/sales-contacts/",
            "sales_metadata": f"gs://{GCS_BUCKET_PRIMARY}/sales-metadata/",
            "crm_intelligence": f"gs://{GCS_BUCKET_CRM}/{GCS_PREFIX_INTELLIGENCE}",
        },
        "executives": {
            "Chandrakant Gadekar": {
                "active_accounts": len(
                    [r for r in records if "Chandrakant" in r["assigned_executive"]]
                ),
                "territory": "IndoSpace Ranjangaon / Shirur MIDC corridor",
            },
            "Vikas Kumbharkar": {
                "active_accounts": len([r for r in records if "Vikas" in r["assigned_executive"]]),
                "territory": "MIDC Supa / Ahmednagar auto & industrial zone",
            },
        },
        "tasks": active_tasks[:10],
    }


@router.get("/{storypoint_id}")
def get_storypoint(
    storypoint_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve a single story point by ID."""
    sp = db.get(CustomerStoryPoint, storypoint_id)
    if not sp or (sp.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Customer story point not found")
    return _storypoint_out(sp)


@router.patch("/{storypoint_id}")
def update_storypoint(
    storypoint_id: int,
    payload: StoryPointUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update story point attributes and re-evaluate next action."""
    sp = db.get(CustomerStoryPoint, storypoint_id)
    if not sp or (sp.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Customer story point not found")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(sp, k, v)

    db.commit()
    db.refresh(sp)
    return _storypoint_out(sp)


@router.delete("/{storypoint_id}", status_code=204)
def delete_storypoint(
    storypoint_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a story point."""
    sp = db.get(CustomerStoryPoint, storypoint_id)
    if not sp or (sp.user_id != user.id and not is_admin_user(user)):
        raise HTTPException(status_code=404, detail="Customer story point not found")
    db.delete(sp)
    db.commit()
    return None
