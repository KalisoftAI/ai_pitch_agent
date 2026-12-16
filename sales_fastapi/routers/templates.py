"""Message template management (email / WhatsApp / LinkedIn / WeChat)."""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..contact_validation import valid_email, valid_phone
from ..database import get_db
from ..governance.audit import log_event
from ..kalika_templates import kalika_library_meta, kalika_template_items
from ..models import Contact, MarketingCompany, MessageTemplate, User
from ..outreach_context import outreach_context
from ..outreach_forms import get_form_links
from ..outreach_templates import (
    CHANNELS,
    DEFAULT_TEMPLATES,
    FUNNEL_STAGES,
    SENDER,
    STRATEGIES,
)
from ..schemas import TemplateCreate, TemplateOut, TemplatePreviewIn, TemplateUpdate
from ..security import get_current_user
from ..services import GCSStorage
from ..templating import looks_html, render_resolved_report, variables_used

router = APIRouter(prefix="/templates", tags=["templates"])

GCS_BUCKET = "kalika_enterprises"
GCS_PATH = "Mail_templates/"
ALLOWED_TEMPLATE_EXTENSIONS = (".html", ".htm", ".txt", ".md")


@router.post("/upload")
async def upload_template(
    file: UploadFile,
    name: str | None = Query(default=None),
    channel: str | None = Query(default=None),
    strategy: str | None = Query(default=None),
    subject: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a template by uploading its file body (HTML/txt/md).

    The file is also stored to ``kalika_enterprises/Mail_templates/`` so a
    later Sync from GCS will pick it up again.
    """
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(ALLOWED_TEMPLATE_EXTENSIONS):
        raise HTTPException(
            status_code=400, detail="Template file must be .html, .htm, .txt or .md"
        )
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded template file is empty")
    try:
        body = raw.decode("utf-8")
    except UnicodeDecodeError:
        body = raw.decode("latin-1")

    tpl_name = (
        name
        or filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
        or "Uploaded template"
    )[:128]
    tpl_channel = (channel or "").strip().lower() or (
        "whatsapp" if "whatsapp" in filename.lower() else "email"
    )
    tpl_strategy = (strategy or "").strip().lower() or "cold_outreach"
    tpl_subject = (subject or "").strip() or tpl_name
    variables = variables_used(tpl_subject + " " + body)

    template = MessageTemplate(
        user_id=user.id,
        name=tpl_name,
        channel=tpl_channel,
        strategy=tpl_strategy,
        funnel_stage="awareness",
        subject=tpl_subject,
        body=body,
        variables=variables,
        is_active=True,
    )
    db.add(template)
    db.commit()
    db.refresh(template)

    path = f"{GCS_PATH}{filename.rsplit('.', 1)[0]}.html"
    gcs = GCSStorage(bucket_name=GCS_BUCKET)
    stored = (
        gcs.upload_bytes(path, body.encode("utf-8"), content_type="text/html")
        if gcs.available
        else False
    )

    log_event(
        db,
        action="template.upload",
        actor_user_id=user.id,
        resource_type="template",
        resource_id=str(template.id),
        tenant_id=user.domain,
        detail={"filename": filename, "gcs_path": path if stored else "", "channel": tpl_channel},
        commit=True,
    )
    return {
        "template": template,
        "gcs_path": path if stored else "",
        "message": f"Uploaded template {tpl_name}",
    }


@router.post("/store-gcs-paths")
def store_template_gcs_paths(paths: list[str], user: User = Depends(get_current_user)):
    """Return info about template files stored under Mail_templates/ for UI sync use."""
    gcs = GCSStorage(bucket_name=GCS_BUCKET)
    if not gcs.available:
        raise HTTPException(status_code=503, detail="GCS is not available")
    return gcs.list_blobs(prefix=GCS_PATH)


@router.get("/meta")
def templates_meta(user: User = Depends(get_current_user)):
    return {
        "channels": CHANNELS,
        "strategies": STRATEGIES,
        "funnel_stages": FUNNEL_STAGES,
        "sender": SENDER,
        "library": kalika_library_meta(),
    }


@router.post("/import-kalika")
def import_kalika_templates(
    update: bool = Query(default=True),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import the bundled Kalika library: 5 HTML emails + 19 WhatsApp templates.

    Rows are upserted per user/channel/name, so re-running the import refreshes
    categories and bodies without creating duplicates. User edits are kept when
    ``update=false``.
    """
    created = updated = skipped = 0
    categories: set[str] = set()
    for item in kalika_template_items():
        categories.add(item["category"])
        existing = (
            db.query(MessageTemplate)
            .filter(
                MessageTemplate.user_id == user.id,
                MessageTemplate.channel == item["channel"],
                func.lower(MessageTemplate.name) == item["name"].lower(),
            )
            .first()
        )
        variables = variables_used(item["subject"] + " " + item["body"])
        if existing is None:
            db.add(
                MessageTemplate(
                    user_id=user.id,
                    name=item["name"],
                    channel=item["channel"],
                    strategy=item["strategy"],
                    funnel_stage=item["funnel_stage"],
                    subject=item["subject"],
                    body=item["body"],
                    category=item["category"],
                    variables=variables,
                    is_active=True,
                )
            )
            created += 1
            continue
        if not update:
            skipped += 1
            continue
        changed = (
            existing.subject != item["subject"]
            or existing.body != item["body"]
            or existing.category != item["category"]
            or existing.channel != item["channel"]
        )
        if changed:
            existing.subject = item["subject"]
            existing.body = item["body"]
            existing.category = item["category"]
            existing.channel = item["channel"]
            existing.variables = variables
            existing.is_active = True
            updated += 1
        else:
            skipped += 1

    db.commit()
    log_event(
        db,
        action="template.import_kalika",
        actor_user_id=user.id,
        resource_type="template",
        resource_id="",
        tenant_id=user.domain,
        detail={"created": created, "updated": updated, "skipped": skipped},
        commit=True,
    )
    return {
        "ok": True,
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "total": created + updated + skipped,
        "categories": sorted(categories),
    }


def _channel_ok(address: str, channel: str) -> bool:
    if channel in {"whatsapp", "wechat", "phone"}:
        return valid_phone(address)
    return valid_email(address)


@router.post("/personalize-preview")
def personalize_preview(
    payload: TemplatePreviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Render the selected template for each recipient using contact/order data.

    Returns resolved content (no ``{{...}}`` left) plus the placeholders whose
    source value was missing, so the UI can flag personalization gaps before a
    send. Order/product values are pulled automatically from Tally/ERP records.
    """
    template = (
        db.query(MessageTemplate)
        .filter(
            MessageTemplate.id == payload.template_id,
            MessageTemplate.user_id.in_([user.id, 0]),
        )
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")

    contact_ids = list(dict.fromkeys(int(x) for x in payload.contact_ids if x))
    phone_channel = payload.channel in {"whatsapp", "wechat"}
    if payload.contact_type == "marketing_companies":
        records = (
            db.query(MarketingCompany)
            .filter(MarketingCompany.user_id == user.id, MarketingCompany.id.in_(contact_ids))
            .order_by(MarketingCompany.company.asc())
            .all()
        )
    else:
        records = (
            db.query(Contact)
            .filter(Contact.user_id == user.id, Contact.id.in_(contact_ids))
            .order_by(Contact.created_at.desc())
            .all()
        )

    subject_src = (
        payload.subject_override if payload.subject_override is not None else template.subject
    ) or ""
    body_src = (payload.body_override if payload.body_override is not None else template.body) or ""
    order_cache: dict[str, dict[str, str]] = {}
    form_links = get_form_links(db)
    previews: list[dict[str, Any]] = []
    missing_fields: dict[str, int] = {}
    recipients_with_missing = 0
    channel_ready = 0

    for record in records:
        is_marketing = payload.contact_type == "marketing_companies"
        company = getattr(record, "company", "") or ""
        requirements = (
            getattr(record, "requirements", "") if is_marketing else getattr(record, "context", "")
        ) or ""
        category = (
            getattr(record, "category", "") if is_marketing else getattr(record, "intent", "")
        ) or ""
        ctx = outreach_context(
            db,
            record,
            company=company,
            requirements=requirements,
            category=category,
            cache=order_cache,
            form_links=form_links,
        )
        subject, subject_missing = render_resolved_report(subject_src, ctx)
        body, body_missing = render_resolved_report(body_src, ctx)
        missing = list(dict.fromkeys(subject_missing + body_missing))
        if missing:
            recipients_with_missing += 1
            for key in missing:
                missing_fields[key] = missing_fields.get(key, 0) + 1
        to_address = (
            getattr(record, "phone", "") if phone_channel else getattr(record, "email", "")
        ) or ""
        if _channel_ok(to_address, payload.channel):
            channel_ready += 1
        if len(previews) >= payload.limit:
            continue
        previews.append(
            {
                "contact_id": record.id,
                "contact_name": ctx.get("contact_name", ""),
                "company": company,
                "email": getattr(record, "email", "") or "",
                "phone": getattr(record, "phone", "") or "",
                "to_address": to_address,
                "subject": subject,
                "body": body,
                "missing": missing,
                "channel_ok": _channel_ok(to_address, payload.channel),
                "auto_fields": {
                    "contact_name": ctx.get("contact_name", ""),
                    "company": ctx.get("company", ""),
                    "product_name": ctx.get("product_name", ""),
                    "order_number": ctx.get("order_number", ""),
                    "order_date": ctx.get("order_date", ""),
                    "order_value": ctx.get("order_value", ""),
                    "order_source": ctx.get("order_source", ""),
                },
            }
        )

    return {
        "channel": payload.channel,
        "total": len(records),
        "channel_ready": channel_ready,
        "recipients_with_missing": recipients_with_missing,
        "missing_fields": missing_fields,
        "count": len(previews),
        "previews": previews,
    }


def _template_out(row: MessageTemplate) -> dict[str, Any]:
    """Serialize a template defensively so legacy rows never break the list."""
    variables = row.variables
    if isinstance(variables, str):
        variables = [v.strip() for v in variables.split(",") if v.strip()]
    if not isinstance(variables, (list, tuple)):
        variables = []
    return {
        "id": row.id,
        "name": row.name or "Untitled",
        "channel": row.channel or "email",
        "strategy": row.strategy or "cold_outreach",
        "funnel_stage": row.funnel_stage or "awareness",
        "subject": row.subject or "",
        "body": row.body or "",
        "category": row.category or "",
        "variables": [str(v) for v in variables],
        "is_active": bool(row.is_active),
        "user_id": row.user_id or 0,
        # System/predefined templates have user_id=0; manual templates are
        # owned by the signed-in user. The UI uses this to offer Delete only
        # for user-created rows (no schema change required).
        "is_user_created": bool(row.user_id),
        "created_at": str(row.created_at),
        "updated_at": str(row.updated_at),
    }


@router.get("")
def list_templates(
    channel: str | None = Query(default=None),
    strategy: str | None = Query(default=None),
    category: str | None = Query(default=None),
    sort: str = Query(default="recent"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Templates with usage stats. ``sort``: recent (default) | name | used."""
    query = db.query(MessageTemplate).filter(
        MessageTemplate.user_id.in_([user.id, 0]), MessageTemplate.is_active.is_(True)
    )
    if channel:
        query = query.filter(MessageTemplate.channel == channel)
    if strategy:
        query = query.filter(MessageTemplate.strategy == strategy)
    if category:
        query = query.filter(MessageTemplate.category == category)
    rows = query.order_by(MessageTemplate.updated_at.desc()).all()
    used: dict[int, int] = {}
    if rows:
        from ..models import Campaign

        for template_id, count in (
            db.query(Campaign.template_id, func.count(Campaign.id))
            .filter(Campaign.template_id.in_([row.id for row in rows]))
            .group_by(Campaign.template_id)
            .all()
        ):
            used[int(template_id)] = int(count)
    items = []
    for row in rows:
        payload = _template_out(row)
        payload["used_count"] = used.get(row.id, 0)
        items.append(payload)
    if sort == "name":
        items.sort(key=lambda x: str(x.get("name") or "").lower())
    elif sort == "used":
        items.sort(key=lambda x: (-x["used_count"], str(x.get("name") or "").lower()))
    return items


@router.post("", response_model=TemplateOut, status_code=201)
def create_template(
    payload: TemplateCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    variables = payload.variables or variables_used(payload.subject + " " + payload.body)
    channel = (payload.channel or "email").lower()
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Template name is required")
    if not (payload.body or "").strip():
        raise HTTPException(status_code=400, detail="Message content is required")
    # Prevent accidental duplicate templates (e.g. double-clicking Save or
    # duplicating the same card twice). Import/seed endpoints are unaffected:
    # they upsert against the same model directly.
    duplicate = (
        db.query(MessageTemplate)
        .filter(
            MessageTemplate.user_id == user.id,
            MessageTemplate.channel == channel,
            func.lower(MessageTemplate.name) == name.lower(),
        )
        .first()
    )
    if duplicate is not None:
        raise HTTPException(
            status_code=409,
            detail=f'A {channel} template named "{name}" already exists. Edit it or use Duplicate to create a copy.',
        )
    if channel in {"whatsapp", "wechat"} and looks_html(payload.body):
        raise HTTPException(
            status_code=400,
            detail="WhatsApp/WeChat templates must be plain text - HTML is rejected (never auto-converted). Create a separate WhatsApp version.",
        )
    payload.name = name
    payload.channel = channel
    template = MessageTemplate(
        user_id=user.id, **payload.model_dump(exclude={"variables"}), variables=variables
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    log_event(
        db,
        action="template.create",
        actor_user_id=user.id,
        resource_type="template",
        resource_id=str(template.id),
        tenant_id=user.domain,
        detail={"channel": template.channel},
        commit=True,
    )
    return template


@router.patch("/{template_id}", response_model=TemplateOut)
def update_template(
    template_id: int,
    payload: TemplateUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    template = (
        db.query(MessageTemplate)
        .filter(MessageTemplate.id == template_id, MessageTemplate.user_id == user.id)
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")
    changed = payload.model_dump(exclude_unset=True)
    for field, value in changed.items():
        setattr(template, field, value)
    if (template.channel or "").lower() in {"whatsapp", "wechat"} and looks_html(
        template.body or ""
    ):
        raise HTTPException(
            status_code=400,
            detail="WhatsApp/WeChat templates must stay plain text - HTML rejected. Save the HTML version under the Email channel instead.",
        )
    if "subject" in changed or "body" in changed:
        template.variables = variables_used(template.subject + " " + template.body)
    db.commit()
    db.refresh(template)
    return template


@router.delete("/{template_id}", status_code=204)
def delete_template(
    template_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    template = (
        db.query(MessageTemplate)
        .filter(MessageTemplate.id == template_id, MessageTemplate.user_id == user.id)
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")
    db.delete(template)
    db.commit()


@router.post("/seed")
def seed_templates(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    existing = {
        (row.name, row.channel)
        for row in db.query(MessageTemplate.name, MessageTemplate.channel)
        .filter(MessageTemplate.user_id == user.id)
        .all()
    }
    created = 0
    for item in DEFAULT_TEMPLATES:
        if (item["name"], item["channel"]) in existing:
            continue
        db.add(
            MessageTemplate(
                user_id=user.id,
                variables=variables_used(item["subject"] + " " + item["body"]),
                **item,
            )
        )
        created += 1
    db.commit()
    return {"created": created, "total": len(DEFAULT_TEMPLATES)}


def _parse_html_metadata(html_content: str, filename: str) -> dict[str, Any]:
    """Extract metadata from HTML template."""
    # Extract title from <title> tag or first <h1>
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html_content, re.IGNORECASE | re.DOTALL)
    h1_match = re.search(r"<h1[^>]*>(.*?)</h1>", html_content, re.IGNORECASE | re.DOTALL)

    name = filename.replace(".html", "").replace("_", " ").title()
    if title_match:
        name = title_match.group(1).strip()
    elif h1_match:
        name = h1_match.group(1).strip()

    # Extract category from filename or path
    category = "email"
    if "whatsapp" in filename.lower():
        category = "whatsapp"
    elif "linkedin" in filename.lower():
        category = "linkedin"
    elif "follow" in filename.lower():
        category = "follow_up"
    elif "intro" in filename.lower():
        category = "introduction"

    # Extract subject from first heading or meta
    subject = name
    subject_match = re.search(
        r'<meta[^>]*name=["\']subject["\'][^>]*content=["\'](.*?)["\']', html_content, re.IGNORECASE
    )
    if subject_match:
        subject = subject_match.group(1).strip()

    return {
        "name": name[:128],
        "subject": subject[:255],
        "body": html_content,
        "category": category,
    }


@router.post("/sync-gcs")
def sync_templates_from_gcs(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sync HTML templates from GCS bucket kalika_enterprises/Mail_templates."""
    gcs = GCSStorage(bucket_name=GCS_BUCKET)
    if not gcs.available:
        raise HTTPException(status_code=503, detail="GCS is not available")

    # List HTML files in Mail_templates folder
    blobs = gcs.list_contacts(prefix=GCS_PATH)
    html_blobs = [b for b in blobs if b["name"].lower().endswith(".html")]

    if not html_blobs:
        return {"synced": 0, "updated": 0, "message": "No HTML templates found in GCS"}

    synced = 0
    updated = 0

    for blob_info in html_blobs:
        blob_name = blob_info["name"]
        filename = blob_name.split("/")[-1]

        # Download HTML content
        html_bytes = gcs.download_blob(blob_name)
        if not html_bytes:
            continue

        try:
            html_content = html_bytes.decode("utf-8")
        except UnicodeDecodeError:
            html_content = html_bytes.decode("latin-1")

        # Parse metadata
        metadata = _parse_html_metadata(html_content, filename)

        # Check if template already exists
        existing = (
            db.query(MessageTemplate)
            .filter(
                MessageTemplate.user_id == user.id,
                MessageTemplate.name == metadata["name"],
            )
            .first()
        )

        if existing:
            # Update existing template
            existing.body = metadata["body"]
            existing.subject = metadata["subject"]
            existing.channel = metadata["category"]
            db.commit()
            updated += 1
        else:
            # Create new template
            template = MessageTemplate(
                user_id=user.id,
                name=metadata["name"],
                channel=metadata["category"],
                strategy="festive",
                funnel_stage="awareness",
                subject=metadata["subject"],
                body=metadata["body"],
                variables=variables_used(metadata["subject"] + " " + metadata["body"]),
                is_active=True,
            )
            db.add(template)
            db.commit()
            synced += 1

    log_event(
        db,
        action="template.sync_gcs",
        actor_user_id=user.id,
        resource_type="template",
        resource_id="",
        tenant_id=user.domain,
        detail={"synced": synced, "updated": updated},
        commit=True,
    )

    return {
        "synced": synced,
        "updated": updated,
        "total": len(html_blobs),
        "message": f"Synced {synced} new templates, updated {updated} existing templates",
    }


@router.post("/sync-specific")
def sync_specific_templates(
    gcs_paths: list[str],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sync specific HTML templates from GCS by path."""
    gcs = GCSStorage(bucket_name=GCS_BUCKET)
    if not gcs.available:
        raise HTTPException(status_code=503, detail="GCS is not available")

    synced = 0
    updated = 0

    for gcs_path in gcs_paths:
        # Download HTML content
        html_bytes = gcs.download_blob(gcs_path)
        if not html_bytes:
            continue

        filename = gcs_path.split("/")[-1]

        try:
            html_content = html_bytes.decode("utf-8")
        except UnicodeDecodeError:
            html_content = html_bytes.decode("latin-1")

        # Parse metadata
        metadata = _parse_html_metadata(html_content, filename)

        # Check if template already exists
        existing = (
            db.query(MessageTemplate)
            .filter(
                MessageTemplate.user_id == user.id,
                MessageTemplate.name == metadata["name"],
            )
            .first()
        )

        if existing:
            # Update existing template
            existing.body = metadata["body"]
            existing.subject = metadata["subject"]
            existing.channel = metadata["category"]
            db.commit()
            updated += 1
        else:
            # Create new template
            template = MessageTemplate(
                user_id=user.id,
                name=metadata["name"],
                channel=metadata["category"],
                strategy="festive",
                funnel_stage="awareness",
                subject=metadata["subject"],
                body=metadata["body"],
                variables=variables_used(metadata["subject"] + " " + metadata["body"]),
                is_active=True,
            )
            db.add(template)
            db.commit()
            synced += 1

    return {
        "synced": synced,
        "updated": updated,
        "message": f"Synced {synced} templates, updated {updated} templates",
    }


@router.post("/import-whatsapp")
def import_whatsapp_templates(
    path: str = Query(
        default="sales-metadata/whatsapp-msg-templates/Kalika_WhatsApp_Message_Templates.xlsx"
    ),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import the WhatsApp message template library from the GCS Excel file.

    Reads the Kalika WhatsApp templates workbook, preserves each template's
    category, emojis and line formatting, resolves the ``{{...}}`` personalization
    fields and upserts them as ``channel="whatsapp"`` templates. Email templates
    are untouched; re-running the import updates rows in place instead of creating
    duplicates (matched on user + whatsapp + name + category).
    """
    from io import BytesIO

    try:
        from openpyxl import load_workbook
    except Exception:  # pragma: no cover - openpyxl is a hard dependency here
        raise HTTPException(status_code=500, detail="openpyxl unavailable on server")

    gcs = GCSStorage(bucket_name="kalika_enterprises")
    if not gcs.available:
        raise HTTPException(status_code=503, detail="GCS is not available")
    tried = [path, "Mail_templates/Kalika_WhatsApp_Message_Templates.xlsx"]
    raw = b""
    for candidate in dict.fromkeys(tried):
        raw = gcs.download_blob(candidate) or b""
        if raw:
            path = candidate
            break
    if not raw:
        raise HTTPException(
            status_code=404,
            detail=f"Template file not found (tried: {', '.join(dict.fromkeys(tried))})",
        )

    try:
        workbook = load_workbook(BytesIO(raw), data_only=True, read_only=True)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(
            status_code=400, detail=f"Could not read workbook: {type(exc).__name__}"
        )

    sheet = workbook.active
    grid = [list(row) for row in sheet.iter_rows(values_only=True)] if sheet is not None else []

    def _norm(value):
        return " ".join(str(value or "").strip().lower().split())

    header_idx = None
    headers = []
    for i, row in enumerate(grid[:12]):
        cells = [_norm(c) for c in row]
        if any(
            ("message" in c or "template" in c or "body" in c or "text" in c) for c in cells
        ) or any("category" in c for c in cells):
            header_idx = i
            headers = cells
            break
    if header_idx is None and grid:
        header_idx = 0
        headers = [_norm(c) for c in grid[0]]

    def find_col(tokens):
        for idx, head in enumerate(headers):
            if any(tok in head for tok in tokens):
                return idx
        return None

    category_idx = find_col(["category", "type", "group", "occasion", "theme"])
    name_idx = find_col(["name", "title", "subject", "template name"])
    message_idx = find_col(["message", "body", "text", "content", "template", "caption"])
    if message_idx is None:
        raise HTTPException(status_code=400, detail="No message/text column found in the workbook")

    def cell(row, idx):
        if idx is None or idx >= len(row) or row[idx] is None:
            return ""
        return str(row[idx]).strip()

    imported = updated = skipped = 0
    categories_seen = set()
    batch_keys = set()
    for row in grid[header_idx + 1 :]:
        if not row or all((c is None or str(c).strip() == "") for c in row):
            continue
        message = cell(row, message_idx)
        if not message:
            continue
        category = cell(row, category_idx) or "General"
        name = cell(row, name_idx) or (message[:40].replace("\n", " ").strip())
        dedup_key = (name[:128].lower(), category[:128].lower())
        if dedup_key in batch_keys:  # duplicate inside the same workbook
            skipped += 1
            continue
        batch_keys.add(dedup_key)
        categories_seen.add(category)

        existing = (
            db.query(MessageTemplate)
            .filter(
                MessageTemplate.user_id == user.id,
                MessageTemplate.channel == "whatsapp",
                MessageTemplate.name == name[:128],
                MessageTemplate.category == category[:128],
            )
            .first()
        )
        detected = variables_used(message)
        if existing is not None:
            if existing.body != message or (existing.variables or []) != detected:
                existing.body = message
                existing.variables = detected
                existing.is_active = True
                updated += 1
            else:
                skipped += 1
            continue
        db.add(
            MessageTemplate(
                user_id=user.id,
                channel="whatsapp",
                strategy="cold_outreach",
                funnel_stage="awareness",
                name=name[:128],
                category=category[:128],
                subject="",
                body=message,
                variables=detected,
                is_active=True,
            )
        )
        imported += 1

    db.commit()
    log_event(
        db,
        action="template.import_whatsapp",
        actor_user_id=user.id,
        resource_type="template",
        resource_id="",
        tenant_id=user.domain,
        detail={"file": path, "imported": imported, "updated": updated, "skipped": skipped},
        commit=True,
    )
    return {
        "ok": True,
        "imported": imported,
        "updated": updated,
        "skipped": skipped,
        "file": path,
        "categories": sorted(categories_seen),
    }
