from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# ---------- Auth ----------
class GoogleLoginIn(BaseModel):
    id_token: str = Field(..., description="Google Identity Services ID token (JWT)")


class PasswordLoginIn(BaseModel):
    username: str = Field(..., min_length=2, max_length=320, description="Username or email")
    password: str = Field(..., min_length=4, max_length=128)


class SetPasswordIn(BaseModel):
    password: str = Field(..., min_length=6, max_length=128)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    name: str
    picture: str
    domain: str
    role: str = "sales"


# ---------- Contacts ----------
class ContactBase(BaseModel):
    company: str = Field(default="", max_length=255)
    name: str = Field(default="", max_length=255)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=512)
    domain: str = Field(default="", max_length=255)
    intent: str = Field(default="", max_length=64)
    context: str = Field(default="", max_length=10_000)
    linkedin_company: str = Field(default="", max_length=512)
    linkedin_profiles: list[str] = Field(default_factory=list)
    address: str = Field(default="", max_length=2_000)
    purchase_contact_name: str = Field(default="", max_length=255)
    purchase_contact_role: str = Field(default="", max_length=255)
    purchase_contact_email: str = Field(default="", max_length=320)
    purchase_contact_phone: str = Field(default="", max_length=512)
    tags: list[str] = Field(default_factory=list)
    notes: str = Field(default="", max_length=10_000)


class ContactCreate(ContactBase):
    source: str = "manual"
    gcs_path: str = ""
    link_to_marketing: bool = False
    category: str = ""
    region: str = ""

    @model_validator(mode="after")
    def require_identifier(self):
        if not any(
            str(v or "").strip()
            for v in (self.email, self.phone, self.name, self.company)
        ):
            raise ValueError("Provide at least an email, phone, name, or company")
        return self


class ContactUpdate(BaseModel):
    company: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    domain: Optional[str] = None
    intent: Optional[str] = None
    context: Optional[str] = None
    linkedin_company: Optional[str] = None
    linkedin_profiles: Optional[list[str]] = None
    address: Optional[str] = None
    purchase_contact_name: Optional[str] = None
    purchase_contact_role: Optional[str] = None
    purchase_contact_email: Optional[str] = None
    purchase_contact_phone: Optional[str] = None
    tags: Optional[list[str]] = None
    notes: Optional[str] = None


class ContactOut(ContactBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source: str
    gcs_path: str
    created_at: datetime
    updated_at: datetime


# ---------- Email ----------
class EmailConnectionCreate(BaseModel):
    email_address: str = Field(..., min_length=3, max_length=320)
    imap_host: str = Field(default="", max_length=255)
    imap_port: int = 993
    smtp_host: str = Field(default="", max_length=255)
    smtp_port: int = 587
    password: str = Field(default="", max_length=512, description="App password; stored encrypted")


class EmailConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_address: str
    imap_host: str
    imap_port: int
    smtp_host: str
    smtp_port: int
    is_connected: bool


class SenderOptionOut(BaseModel):
    key: str
    email_address: str
    label: str
    is_default: bool


class SendMailIn(BaseModel):
    to: str = Field(..., min_length=3, max_length=320)
    subject: str = Field(..., min_length=1, max_length=998)
    body: str = Field(..., min_length=1, max_length=100_000)


class EmailSyncIn(BaseModel):
    batch: Optional[int] = Field(
        default=None, ge=20, le=50, description="Mails per sync batch (20-50)"
    )
    full: bool = False  # false -> incremental (checkpoint) / today only on first run
    query: str = Field(default="", max_length=256)
    sender: str = Field(default="", max_length=320)
    since: Optional[datetime] = None
    until: Optional[datetime] = None
    unread_only: bool = False
    before_uid: Optional[int] = Field(
        default=None, ge=1, description="Pagination cursor (older mails)"
    )


class EmailTestSendIn(BaseModel):
    to: str = Field(default="", max_length=320)  # empty -> own mailbox (safe default)
    subject: str = Field(default="", max_length=998)
    body: str = Field(default="", max_length=100_000)
    html: bool = True
    template_id: Optional[int] = None
    contact_id: Optional[int] = None
    contact_type: str = Field(
        default="marketing_companies", pattern="^(contacts|marketing_companies)$"
    )


class SchedulerRunIn(BaseModel):
    notify_email: bool = True


class EmailFetchIn(BaseModel):
    query: str = Field(default="", max_length=256)
    sender: str = Field(default="", max_length=320)
    intent: str = Field(default="", max_length=64)
    since: Optional[datetime] = None
    until: Optional[datetime] = None
    unread_only: bool = False
    include_context: bool = True
    include_body: bool = False
    context_chars: int = Field(default=280, ge=80, le=1000)
    limit: int = Field(default=15, ge=1, le=50)

    @model_validator(mode="after")
    def validate_date_window(self):
        if self.since and self.until and self.since.date() > self.until.date():
            raise ValueError("since must be on or before until")
        return self


class EmailMessageContextOut(BaseModel):
    uid: str
    subject: str
    sender: str
    date: str
    intent: str
    context: str = ""
    body: Optional[str] = None


class EmailFetchOut(BaseModel):
    connection_id: int
    source: str = "imap"
    count: int
    scanned: int
    messages: list[EmailMessageContextOut]
    filters: dict[str, Any]
    options: dict[str, Any]


class GoogleMailboxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email_address: str
    is_connected: bool
    scopes: str
    last_checked_at: Optional[datetime] = None


class GoogleOAuthAuthorizeOut(BaseModel):
    authorization_url: str
    expires_in: int


# ---------- LinkedIn / Reddit ----------
class LinkedInSearchIn(BaseModel):
    keywords: list[str] = Field(default_factory=lambda: ["procurement", "scm", "hiring"])
    location: str = ""


class RedditSearchIn(BaseModel):
    subreddits: list[str] = Field(default_factory=lambda: ["jobs", "recruiting"])
    keywords: list[str] = Field(default_factory=lambda: ["hiring", "procurement"])


class YouTubeSearchIn(BaseModel):
    queries: list[str] = Field(default_factory=lambda: ["hiring procurement", "supply chain"])
    max_results: int = Field(default=10, ge=1, le=50)


# ---------- WhatsApp ----------
class WhatsAppSendIn(BaseModel):
    phone_number: str
    message: str


# ---------- Wechaty gateway / WhatsApp ----------
class WhatsAppMediaIn(BaseModel):
    type: str = Field(default="image", max_length=32)
    source: Optional[str] = Field(default=None, max_length=32)
    value: Optional[str] = Field(default=None)
    url: Optional[str] = None
    path: Optional[str] = None
    base64: Optional[str] = None
    mimetype: Optional[str] = Field(default=None, max_length=128)
    fileName: Optional[str] = Field(default=None, max_length=255)
    caption: Optional[str] = Field(default=None, max_length=4096)


class WhatsAppSendRequest(BaseModel):
    to: str = Field(..., min_length=1, max_length=128)
    text: str = Field(default="", max_length=4096)
    message: Optional[str] = Field(default=None, max_length=4096)
    media: Optional[WhatsAppMediaIn] = None
    integration: Optional[str] = Field(default=None, max_length=32)
    image_url: str = Field(default="", max_length=1024)


class WhatsAppSendResponse(BaseModel):
    ok: bool
    id: str
    to: str
    status: str
    provider: str = ""
    integration: str = ""


class WhatsAppInbound(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = ""
    from_id: str = Field(default="", alias="from")
    from_name: str = ""
    room: Optional[str] = None
    text: str = Field(default="", max_length=10_000)
    timestamp: Optional[int] = None
    provider: str = ""


class WhatsAppMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    phone_number: str
    message: str
    status: str
    created_at: datetime
    sent_at: Optional[datetime] = None


# ---------- Message templates ----------
class TemplateBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    channel: str = Field(default="email", max_length=32)
    strategy: str = Field(default="cold_outreach", max_length=32)
    funnel_stage: str = Field(default="awareness", max_length=32)
    subject: str = Field(default="", max_length=255)
    body: str = Field(default="", max_length=20_000)
    category: str = Field(default="", max_length=128)
    variables: list[str] = Field(default_factory=list)
    is_active: bool = True

    @field_validator("variables", mode="before")
    @classmethod
    def _coerce_variables(cls, value):
        """Legacy rows may store variables as a comma string; normalise to list."""
        if value is None:
            return []
        if isinstance(value, str):
            import json

            try:
                parsed = json.loads(value)
                if isinstance(parsed, list):
                    return [str(v) for v in parsed]
            except (ValueError, TypeError):
                pass
            return [v.strip() for v in value.split(",") if v.strip()]
        if isinstance(value, (list, tuple)):
            return [str(v) for v in value]
        return []


class TemplateCreate(TemplateBase):
    pass


class TemplateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=128)
    channel: Optional[str] = Field(default=None, max_length=32)
    strategy: Optional[str] = Field(default=None, max_length=32)
    funnel_stage: Optional[str] = Field(default=None, max_length=32)
    subject: Optional[str] = Field(default=None, max_length=255)
    body: Optional[str] = Field(default=None, max_length=20_000)
    category: Optional[str] = Field(default=None, max_length=128)
    variables: Optional[list[str]] = None
    is_active: Optional[bool] = None


class TemplatePreviewIn(BaseModel):
    template_id: int
    channel: str = Field(default="email", max_length=32)
    contact_type: Literal["contacts", "marketing_companies"] = "marketing_companies"
    contact_ids: list[int] = Field(default_factory=list)
    subject_override: Optional[str] = Field(default=None, max_length=255)
    body_override: Optional[str] = Field(default=None, max_length=20_000)
    limit: int = Field(default=50, ge=1, le=200)


class OutreachFormLinksIn(BaseModel):
    feedback_url: Optional[str] = Field(default=None, max_length=500)
    review_url: Optional[str] = Field(default=None, max_length=500)
    meeting_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("feedback_url", "review_url", "meeting_url")
    @classmethod
    def _clean_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not cleaned.lower().startswith(("http://", "https://", "mailto:")):
            raise ValueError("Link must start with http://, https:// or mailto:")
        return cleaned


class OutreachFormLinksOut(BaseModel):
    feedback_url: str
    review_url: str
    meeting_url: str
    source: str = "default"


class CustomerFeedbackIn(BaseModel):
    name: str = Field(default="", max_length=120)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=60)
    company: str = Field(default="", max_length=255)
    order_number: str = Field(default="", max_length=120)
    product_name: str = Field(default="", max_length=255)
    rating: int = Field(default=5, ge=1, le=5)
    message: str = Field(..., min_length=1, max_length=2000)


class ProductReviewIn(BaseModel):
    name: str = Field(default="", max_length=120)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=60)
    company: str = Field(default="", max_length=255)
    product_name: str = Field(default="", max_length=255)
    rating: int = Field(default=5, ge=1, le=5)
    title: str = Field(default="", max_length=160)
    message: str = Field(..., min_length=1, max_length=2000)


class CustomerFormOut(BaseModel):
    id: int
    category: str
    created_at: datetime


class TemplateOut(TemplateBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
    used_count: int = 0


# ---------- Campaigns (bulk outreach) ----------
class CampaignFilter(BaseModel):
    intent: str = ""
    source: str = ""
    contact_type: Literal["contacts", "marketing_companies"] = "contacts"
    q: str = ""
    category: str = ""
    call_status: str = ""
    funnel_stage: str = ""
    limit: int = Field(default=50, ge=1, le=1000)
    contact_ids: list[int] = Field(default_factory=list)


class CampaignCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    channel: str = Field(default="email", max_length=32)
    strategy: str = Field(default="cold_outreach", max_length=32)
    template_id: int
    use_ai: bool = True
    auto_send: bool = False
    image_url: str = Field(default="", max_length=1024)
    video_url: str = Field(default="", max_length=1024)
    catalog_url: str = Field(default="", max_length=1024)
    subject_override: Optional[str] = Field(default=None, max_length=255)
    body_override: Optional[str] = Field(default=None, max_length=20_000)
    connection_id: Optional[int] = Field(default=None, gt=0)
    sender_key: Optional[str] = Field(default=None, max_length=32)
    filter: CampaignFilter = Field(default_factory=CampaignFilter)


class CampaignMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    campaign_id: int
    contact_id: int
    contact_name: str = ""
    to_address: str
    rendered_subject: str
    rendered_body: str
    image_url: str = ""
    status: str
    error: str
    provider_id: str
    sent_at: Optional[datetime] = None
    opened_at: Optional[datetime] = None
    clicked_at: Optional[datetime] = None
    created_at: datetime


class CampaignMessageUpdate(BaseModel):
    rendered_subject: Optional[str] = Field(default=None, max_length=255)
    rendered_body: Optional[str] = Field(default=None, max_length=20_000)
    approve: bool = False


class CampaignOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    channel: str
    strategy: str
    template_id: int
    ai_model: str
    status: str
    image_url: str = ""
    total: int
    sent_count: int
    failed_count: int
    opened_count: int = 0
    clicked_count: int = 0
    created_at: datetime
    updated_at: datetime


class CampaignDetail(CampaignOut):
    messages: list[CampaignMessageOut] = Field(default_factory=list)


class CampaignSendResult(BaseModel):
    campaign_id: int
    status: str
    sent: int
    failed: int
    skipped: int


# ---------- Feedback ----------
class FeedbackIn(BaseModel):
    category: str = Field(default="general", max_length=32)
    rating: int = Field(default=5, ge=1, le=5)
    message: str = Field(..., min_length=1, max_length=5_000)
    page: str = Field(default="", max_length=64)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category: str
    rating: int
    message: str
    page: str
    status: str
    notified: bool
    created_at: datetime


# ---------- Governance / Audit ----------
class AuditEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    action: str
    resource_type: str
    resource_id: str
    status: str
    created_at: datetime


# ---------- LLM / SLM routing ----------
class LLMRunIn(BaseModel):
    task: str = Field(..., min_length=1, max_length=64)
    prompt: str = Field(..., min_length=1, max_length=20_000)
    system: str = Field(default="", max_length=10_000)
    temperature: float = Field(default=0.2, ge=0.0, le=1.0)


class LLMRunOut(BaseModel):
    task: str
    tier: str
    provider: str
    model: str
    output: str
    input_tokens: int
    output_tokens: int
    cost_micros: int
    fallback_used: bool
    guardrails: dict[str, Any]


# ---------- Events ----------
class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    event_url: str
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    when_text: str
    location: str
    mode: str
    status: str
    organiser: str
    attendance: str
    about: str
    todo: str
    source_sheet: str
    source_row: int


class EventSummaryOut(BaseModel):
    events: int = 0
    upcoming: int = 0
    next_30_days: int = 0
    past: int = 0
    online: int = 0
    in_person: int = 0
    hybrid: int = 0
    unscheduled: int = 0
    recipients: int = 0
    queued_messages: int = 0
    sent_messages: int = 0
    failed_messages: int = 0
    last_imported_at: Optional[datetime] = None


class EventImportIn(BaseModel):
    source_path: str = Field(default="", max_length=512)
    include_contacts: bool = True
    include_events: bool = True


class EventImportOut(BaseModel):
    events_imported: int = 0
    events_updated: int = 0
    contacts_imported: int = 0
    contacts_updated: int = 0
    sheets: list[str] = Field(default_factory=list)
    source: str = ""


class EventRecipientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    phone: str
    name: str
    company: str
    notes: str


class EventTemplateOut(BaseModel):
    event_id: int
    template: str
    variables: list[str] = Field(default_factory=list)
    preview: str = ""
    preview_name: str = ""
    recipient_count: int = 0


class EventScheduleIn(BaseModel):
    recipient_ids: list[int] = Field(default_factory=list, max_length=200)
    # Omitted means "use the default event template"; an empty string is a
    # client bug and is rejected by the router.
    template: Optional[str] = Field(default=None, max_length=4_096)
    scheduled_at: Optional[datetime] = None
    preview_only: bool = False


class EventScheduleOut(BaseModel):
    event_id: int
    queued: int = 0
    skipped: int = 0
    scheduled_at: Optional[datetime] = None
    preview: str = ""
    unresolved: list[str] = Field(default_factory=list)
    message_ids: list[int] = Field(default_factory=list)


class EventMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    recipient_id: int
    phone: str
    body: str
    status: str
    scheduled_at: Optional[datetime] = None
    sent_at: Optional[datetime] = None
    error: str
    created_at: datetime


class EventMessageListOut(BaseModel):
    items: list[EventMessageOut] = Field(default_factory=list)
    counts: dict[str, int] = Field(default_factory=dict)


class EventSendResultOut(BaseModel):
    message_id: int
    ok: bool
    status: str
    phone: str = ""
    error: str = ""


# ---------- Marketing companies ----------
class MarketingCompanyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company: str = ""
    company_key: str = ""
    contact_name: str = ""
    phone: str = ""
    phone_key: str = ""
    email: str = ""
    category: str = ""
    call_status: str = ""
    raw_call_status: str = ""
    address: str = ""
    region: str = ""
    details_sent: str = ""
    whatsapp_status: str = ""
    quotation_status: str = ""
    requirements: str = ""
    funnel_stage: str = "awareness"
    sales_progress: str = "new"
    next_action: str = ""
    follow_up_date: str = ""
    follow_up_completed_at: str = ""
    deal_status: str = ""
    deal_value: float = 0.0
    closing_date: str = ""
    deal_remarks: str = ""
    segment: str = ""
    marketing_approved: bool = False
    source_reference: str = ""
    last_channel: str = ""
    last_status: str = ""
    last_activity_at: Optional[datetime] = None
    source_sheet: str = ""
    source_file: str = ""
    source_row: int = 0
    created_at: datetime
    updated_at: datetime


class MarketingCompanyCreate(BaseModel):
    company: str = Field(..., min_length=1, max_length=255)
    contact_name: str = ""
    phone: str = ""
    email: str = ""
    category: str = ""
    call_status: str = ""
    raw_call_status: str = ""
    address: str = ""
    region: str = ""
    details_sent: str = ""
    whatsapp_status: str = ""
    quotation_status: str = ""
    requirements: str = ""
    segment: str = ""
    funnel_stage: str = "awareness"
    sales_progress: str = "new"
    next_action: str = ""
    follow_up_date: str = ""


class MarketingCompanyUpdate(BaseModel):
    company: Optional[str] = None
    contact_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    category: Optional[str] = None
    call_status: Optional[str] = None
    raw_call_status: Optional[str] = None
    address: Optional[str] = None
    region: Optional[str] = None
    details_sent: Optional[str] = None
    whatsapp_status: Optional[str] = None
    quotation_status: Optional[str] = None
    requirements: Optional[str] = None
    segment: Optional[str] = None
    funnel_stage: Optional[str] = None
    sales_progress: Optional[str] = None
    next_action: Optional[str] = None
    follow_up_date: Optional[str] = None
    follow_up_completed_at: Optional[str] = None
    deal_status: Optional[str] = None
    deal_value: Optional[float] = None
    closing_date: Optional[str] = None
    deal_remarks: Optional[str] = None


class MarketingImportResult(BaseModel):
    ok: bool = True
    imported: int = 0
    updated: int = 0
    skipped: int = 0
    duplicates: int = 0
    duplicate_phones: int = 0
    source: str = ""
    sheets: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
