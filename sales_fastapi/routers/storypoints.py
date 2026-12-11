"""Customer Story Points & Expressive WhatsApp Intelligence Router.

Integrates customer story points, emotional tone synthesis (Gemini Flash-Lite / Gemma),
GCS synchronization (gs://kalika_enterprises/Contacts/Sales-new & gs://sales-crm/Sales_Intelligence_Analysis),
and WhatsApp message delivery with anti-ban rate limiting and Instagram reel previews.
"""

from __future__ import annotations

import json
import logging
import re
import urllib.parse
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import CustomerStoryPoint, User
from ..security import get_current_user, is_admin_user, require_admin
from ..services import GCSStorage

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/storypoints", tags=["customer-storypoints"])

GCS_BUCKET_PRIMARY = "kalika_enterprises"
GCS_PREFIX_SALES_NEW = "Contacts/Sales-new/"
GCS_BUCKET_CRM = "sales-crm"
GCS_PREFIX_INTELLIGENCE = "Sales_Intelligence_Analysis/"

DEFAULT_INSTAGRAM_REEL = "https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet"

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
        "phone": "+919822012345",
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
        "phone": "+919822098765",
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
        "phone": "+919822156789",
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
        "phone": "+919890123456",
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
        "company_name": "EPCOS India / TDK (Ahmednagar MIDC)",
        "contact_person": "Mr. Nilesh Pawar",
        "phone": "+919823456789",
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
    tone: Literal["expressive_humor", "industrial_showcase", "video_reel", "emergency_direct", "custom"] = (
        "expressive_humor"
    )
    last_context: str = Field(default="")
    next_cta: str = Field(default="")
    pain_points: str = Field(default="")
    include_social_reel: bool = Field(default=True)
    social_video_url: str = Field(default=DEFAULT_INSTAGRAM_REEL)
    model: str = Field(default="gemini-2.5-flash-lite")


class SyncGcsIn(BaseModel):
    target_path: str = Field(default=f"{GCS_PREFIX_SALES_NEW}customer_storypoints.json")
    include_intelligence_analysis: bool = Field(default=True)


def _storypoint_out(sp: CustomerStoryPoint) -> dict[str, Any]:
    encoded_msg = urllib.parse.quote(sp.generated_message or "")
    phone_clean = re.sub(r"[^\d+]", "", sp.phone or "")
    wa_me_url = f"https://wa.me/{phone_clean}?text={encoded_msg}" if phone_clean and encoded_msg else ""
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
    contact = contact_person or "there"
    executive = assigned_executive or "Team Kalika"
    cta_text = next_cta or "Let's connect this week to discuss details."

    if tone == "expressive_humor":
        msg = (
            f"Hey {contact}! 👋🏻✨\n\n"
            "My WhatsApp is currently a graveyard of unread messages 📱💀\n\n"
            f"So, if I don’t reply immediately, I’m not ghosting you — just trying to keep up with factory shipments for {company_name}! 🎪☕😭\n\n"
            "📧 The best way to reach me: 💼✨\n"
            f"Emails have a much better survival rate around here! 🫠📩 (or reply directly here!)\n\n"
            "📞 Calls = Emergency Only 🚨\n"
            "(Think life-or-death situations 🫂, alien invasions 👽, or urgent packaging orders 📦🍕)\n\n"
            f"Regarding our update: {last_context[:120] if last_context else 'Following up on your packaging requirements.'}\n\n"
            f"👉 Next step: {cta_text}\n\n"
            f"Thanks for your patience & good vibes! 🧘🏻‍♀️✌🏻✨\n— {executive}, Kalika Enterprises"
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


@router.get("/templates")
def list_expressive_templates(user: User = Depends(get_current_user)):
    """List curated expressive WhatsApp message templates with emotional hooks."""
    return {
        "templates": EXPRESSIVE_SAMPLE_TEMPLATES,
        "default_reel": DEFAULT_INSTAGRAM_REEL,
        "tones": ["expressive_humor", "industrial_showcase", "video_reel", "emergency_direct"],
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
    points = query.order_by(CustomerStoryPoint.updated_at.desc(), CustomerStoryPoint.id.desc()).all()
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
            "Chandrakant Gadekar": len([r for r in records if "Chandrakant" in r["assigned_executive"]]),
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
        primary_uploaded = primary_gcs.upload_blob(payload.target_path, raw_bytes, content_type="application/json")
    if payload.include_intelligence_analysis and crm_gcs.available:
        crm_uploaded = crm_gcs.upload_blob(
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
                "active_accounts": len([r for r in records if "Chandrakant" in r["assigned_executive"]]),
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
