"""Enhanced marketing workbook import router.

Analyzes the marketing_list_kalika18.xlsx workbook structure and imports
records into marketing_companies table with contact matching.
"""

from __future__ import annotations

import re
from io import BytesIO
from typing import Any

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from sqlalchemy.orm import Session

from ..contact_validation import normalize_email
from ..database import get_db
from ..models import Contact, MarketingCompany, User
from ..sales_activity import invalidate_summary_cache
from ..schemas import (
    MarketingImportResult,
)
from ..security import get_current_user
from ..services import GCSStorage

router = APIRouter(prefix="/enhanced-import", tags=["enhanced-import"])

# -------------------------------------------------------------------------- #
# Canonical call-status values (same as existing marketing_companies.py)
# -------------------------------------------------------------------------- #
CALL_STATUS_CANONICAL = (
    (
        "not answered",
        ("not answered", "not answer", "call not received", "no answer", "not recieved"),
    ),
    ("invalid number", ("invalid number", "invalid no", "invalid", "wrong number", "wrong no")),
    ("busy", ("busy now", "busy", "busy later")),
    ("switched off", ("switched off", "switch off", "switchoff", "switched of")),
    ("not interested", ("not interested", "not intrested", "no interest")),
    ("call later", ("call later", "call afterwards", "call after", "call back")),
    (
        "no requirement",
        (
            "no requirement",
            "no requirements",
            "no rerequirement",
            "no reuirements",
            "no req",
            "no requirment",
        ),
    ),
    (
        "details sent",
        ("details sent", "details send", "mail and company profile sent", "company profile sent"),
    ),
    ("reached", ("reached", "answered", "connected", "done", "positive", "converted")),
    ("quotation sent", ("quotation sent", "quote sent", "rate sent")),
    ("pending", ("pending", "new", "n/a", "na")),
)

SOURCE_REFRESH_FIELDS = (
    "phone",
    "phone_key",
    "email",
    "category",
    "call_status",
    "requirements",
    "contact_name",
)

FUNNEL_STAGES = ("awareness", "interest", "decision", "action")
SALES_PROGRESS = (
    "new",
    "video_sent",
    "catalog_sent",
    "requirements_requested",
    "rate_requested",
    "quote_sent",
    "material_sent",
    "won",
    "lost",
)

LEGACY_SALES_PROGRESS = ("contacted", "interested", "quoted", "negotiating")


def _normalise_company_key(value: str) -> str:
    """Stable per-user match key derived from the company name."""
    clean = re.sub(r"\s+", " ", (value or "").strip()).lower()
    clean = re.sub(r"[^a-z0-9 ]+", " ", clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    clean = re.sub(r"\b(pvt|private|ltd|limited|llp|inc|co|company)\b", " ", clean)
    return re.sub(r"\s+", " ", clean).strip()[:255]


def _normalise_phone(value: Any) -> tuple[str, str]:
    """Return (display digits, 10-digit match key) for a workbook phone cell."""
    text = re.sub(r"\s+", " ", str(value or "").strip())
    if not text or text.startswith("#"):
        return "", ""
    first = re.split(r"[,;|\n]| {2,}", text)[0]
    digits = re.sub(r"\D", "", first)
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) < 8:
        return "", ""
    key = digits[-10:] if len(digits) >= 10 else ""
    return digits[:30], key


def _normalise_call_status(value: Any) -> str:
    text = re.sub(r"\s+", " ", str(value or "").lower()).strip()
    if not text:
        return ""
    for canonical, aliases in CALL_STATUS_CANONICAL:
        if text in aliases:
            return canonical
    for canonical, aliases in CALL_STATUS_CANONICAL:
        if any(alias in text for alias in aliases if len(alias) > 5):
            return canonical
    return text[:255]


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    text = str(value).strip()
    return text if text.lower() != "nan" else ""


def _clip(value: Any, limit: int) -> str:
    text = "" if value is None else str(value).strip()
    return text[:limit]


def _safe(row: tuple, idx: int) -> Any:
    if idx < 0 or idx >= len(row):
        return ""
    return row[idx]


def _index(headers: list[str], *candidates: str) -> int:
    for candidate in candidates:
        target = candidate.lower()
        for idx, header in enumerate(headers):
            if header == target:
                return idx
    return -1


# -------------------------------------------------------------------------- #
# Workbook mappers for marketing_list_kalika18.xlsx
# -------------------------------------------------------------------------- #


def _map_company_contact(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map a company contact row."""
    name = _cell(_safe(row, _index(headers, "company", "company name")))
    if not name:
        return None
    return {
        "company": name,
        "contact_name": _cell(
            _safe(row, _index(headers, "contact person", "purchase_dept_contact", "contact"))
        ),
        "phone": _cell(
            _safe(
                row,
                _index(
                    headers,
                    "phone",
                    "contact",
                    "purchase_dept_contact",
                    "contact no.",
                    "contact no.",
                ),
            )
        ),
        "email": _cell(
            _safe(row, _index(headers, "email", "email no.", "email no. ", "purchase_dept_email"))
        ),
        "category": _cell(_safe(row, _index(headers, "category", "category "))),
        "call_status": _cell(_safe(row, _index(headers, "call status", "call status "))),
        "requirements": _cell(_safe(row, _index(headers, "requirements"))),
    }


def _map_call_log(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map sheet3 daily calling log."""
    text = _cell(_safe(row, 0))
    if not text or text.lower().startswith("date"):
        return None
    calls = _cell(_safe(row, 1))
    if not calls:
        return None
    return {
        "date": _cell(_safe(row, 0)),
        "calls": int(calls),
        "answered": _cell(_safe(row, 2)),
        "requirements": _cell(_safe(row, 3)),
        "quotations_sent": _cell(_safe(row, 4)),
    }


def _map_details_sent(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map details-sent dispatch log."""
    company = _cell(_safe(row, 1))
    if not company or company.lower().startswith("purchase_manager"):
        return None
    status = _cell(_safe(row, 7))
    requirement = " | ".join(p for p in (_cell(_safe(row, 8)), _cell(_safe(row, 9))) if p)
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 2)),
        "phone": _cell(_safe(row, 3)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Details sent",
        "call_status": status or "details sent",
        "requirements": requirement,
    }


def _map_requirements_received(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map requirements received log."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    requirement = " | ".join(p for p in (_cell(_safe(row, 2)), _cell(_safe(row, 3))) if p)
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 3)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Requirements received",
        "call_status": "",
        "requirements": requirement,
    }


def _map_whatsapp_message(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map WhatsApp message log."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 2)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "WhatsApp message",
        "call_status": "",
        "requirements": "",
    }


def _map_quotation_sent(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map quotation sent log."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 2)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Quotation sent",
        "call_status": "",
        "requirements": "",
    }


def _map_follow_up_date(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map follow-up date tracking."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 2)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Follow-up",
        "call_status": "",
        "requirements": "",
        "follow_up_date": _cell(_safe(row, 2)),
    }


def _map_details_shared(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map details shared with customers."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 2)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Details shared",
        "call_status": "",
        "requirements": "",
    }


def _map_customer_connections(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map customer connection log."""
    company = _cell(_safe(row, 1))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": _cell(_safe(row, 0)),
        "phone": _cell(_safe(row, 2)),
        "email": _cell(_safe(row, 4)) if "@" in _cell(_safe(row, 4)) else "",
        "category": "Customer connection",
        "call_status": "",
        "requirements": "",
    }


def _map_dec_enquiries(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """Map dec enquiries (Instagram/WhatsApp)."""
    company = _cell(_safe(row, 0))
    if not company or company.lower().startswith("pune tarkari"):
        return None
    phone = _cell(_safe(row, 1))
    location = _cell(_safe(row, 2))
    requirement = " | ".join(p for p in (_cell(_safe(row, 3)), _cell(_safe(row, 4))) if p)
    if not company.strip() and not phone:
        return None
    return {
        "company": company.strip() or f"Enquiry {phone}",
        "contact_name": "",
        "phone": phone,
        "email": "",
        "category": "Dec enquiry",
        "call_status": "",
        "requirements": " | ".join(p for p in (location, requirement) if p),
    }


# -------------------------------------------------------------------------- #
# Parse the new marketing_list_kalika18.xlsx workbook
# -------------------------------------------------------------------------- #


def _parse_new_workbook(raw: bytes) -> dict[str, list[dict[str, Any]]]:
    """Parse marketing_list_kalika18.xlsx into typed sheet records."""
    from openpyxl import load_workbook

    workbook = load_workbook(filename=BytesIO(raw), read_only=True, data_only=True)
    sheet_map = {name.lower(): name for name in workbook.sheetnames}
    seen_sheets: set[str] = set()
    out: dict[str, list[dict[str, Any]]] = {}

    sheet_mappers: list[tuple[str, callable]] = [
        ("company contact", _map_company_contact),
        ("main company list", _map_company_contact),
        ("contact log", _map_company_contact),
        ("call log", _map_call_log),
        ("daily call log", _map_call_log),
        ("requirements", _map_requirements_received),
        ("details sent", _map_details_sent),
        ("whatsapp log", _map_whatsapp_message),
        ("whatsapp messages", _map_whatsapp_message),
        ("quotation sent", _map_quotation_sent),
        ("follow-up list", _map_follow_up_date),
        ("follow up list", _map_follow_up_date),
        ("details shared", _map_details_shared),
        ("customer connections", _map_customer_connections),
        ("dec enquiries", _map_dec_enquiries),
    ]

    for sheet_key, mapper in sheet_mappers:
        sheet_name = sheet_map.get(sheet_key) or sheet_key.strip()
        if not sheet_name or sheet_name in seen_sheets:
            continue
        seen_sheets.add(sheet_name)

        if sheet_name not in workbook.sheetnames:
            continue

        sheet = workbook[sheet_name]
        row_iter = sheet.iter_rows(values_only=True)
        try:
            header_row = next(row_iter)
        except StopIteration:
            continue

        headers = [_cell(value).lower() for value in header_row]
        rows: list[dict[str, Any]] = []
        for row in row_iter:
            record = mapper(headers, row)
            if record:
                record["source_sheet"] = sheet_name
                rows.append(record)

        if rows:
            out[sheet_name] = rows

    workbook.close()
    return out


# -------------------------------------------------------------------------- #
# Safe upsert with contact matching
# -------------------------------------------------------------------------- #


def _find_or_create_marketing_company(
    db: Session,
    user_id: int,
    company: str,
    company_key: str,
    phone: str,
    phone_key: str,
    email: str,
    **values: Any,
) -> tuple:
    """Find existing or create new MarketingCompany with contact matching logic."""
    existing_rows = db.query(MarketingCompany).filter(MarketingCompany.user_id == user_id).all()
    by_key: dict[str, MarketingCompany] = {row.company_key: row for row in existing_rows}
    by_phone: dict[str, MarketingCompany] = {
        row.phone_key: row for row in existing_rows if row.phone_key
    }

    # Try match by company key first
    target = by_key.get(company_key)

    # Fallback: match by phone key
    if target is None and phone_key:
        target = by_phone.get(phone_key)

    # Fallback: match by company name (ilike)
    if target is None:
        target = (
            db.query(MarketingCompany)
            .filter(
                MarketingCompany.user_id == user_id,
                MarketingCompany.company.ilike(company),
            )
            .first()
        )

    # Fallback: match by contact with same email
    if target is None and email:
        contact_with_email = db.query(Contact).filter(Contact.email == email).first()
        if contact_with_email:
            target = (
                db.query(MarketingCompany)
                .filter(
                    MarketingCompany.user_id == user_id,
                    MarketingCompany.company.ilike(contact_with_email.company),
                )
                .first()
            )

    if target is None:
        # Create new MarketingCompany
        target = MarketingCompany(
            user_id=user_id,
            company=company,
            company_key=company_key,
            funnel_stage="awareness",
            sales_progress="new",
            contact_name=values.get("contact_name", "") or "",
            phone=phone or "",
            phone_key=phone_key,
            email=email,
            category=values.get("category", "") or "",
            call_status=values.get("call_status", "") or "",
            requirements=values.get("requirements", "") or "",
            source_sheet=values.get("source_sheet", "") or "",
        )
        db.add(target)
        db.commit()
        db.refresh(target)
        return target, "imported"

    # Existing company found - update source-owned fields only
    changed = False
    limits = {
        "phone": 255,
        "email": 320,
        "category": 255,
        "call_status": 255,
        "requirements": 100_000,
        "next_action": 10_000,
    }
    for field in [
        "contact_name",
        "phone",
        "phone_key",
        "email",
        "category",
        "call_status",
        "requirements",
        "next_action",
    ]:
        new_value = values.get(field, "")
        target_value = getattr(target, field, "")
        if new_value and (not target_value or new_value != target_value):
            if field == "email":
                setattr(target, field, normalize_email(new_value)[:320])
            elif field == "phone":
                setattr(target, field, phone or new_value)
                if phone_key:
                    target.phone_key = phone_key
            else:
                setattr(target, field, new_value[: limits[field]] if field in limits else new_value)
            changed = True

    # Provenance: next action only ever filled when empty
    next_action = values.get("next_action", "")
    if next_action and not target.next_action:
        target.next_action = next_action
        changed = True

    if changed:
        db.commit()
        db.refresh(target)
        # Log activity transition
        try:
            from ..sales_activity import record_activity

            activity_fields = {
                "funnel_stage",
                "sales_progress",
                "deal_status",
                "follow_up_completed_at",
            }
            changed_fields = [k for k in values if k in activity_fields]
            if changed_fields:
                record_activity(
                    db,
                    user_id,
                    activity_type="stage",
                    event="stage_change",
                    contact_id=target.id,
                    company_key=target.company_key,
                    channel="crm",
                    outcome=str(next(iter(changed_fields))) or "completed",
                    value_inr=float(target.deal_value or 0),
                    detail=f"Updated from {values.get('source_sheet') or target.source_sheet or 'workbook'}",
                )
        except Exception:
            pass
        return target, "updated"

    return target, "skipped"


# -------------------------------------------------------------------------- #
# Import endpoint
# -------------------------------------------------------------------------- #


@router.post("/workbook", response_model=MarketingImportResult)
async def import_enhanced_workbook(
    request: Request,
    file: UploadFile | None = File(default=None),
    bucket: str = Form(default=""),
    path: str = Form(default=""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import marketing_list_kalika18.xlsx with full sheet analysis and contact matching."""
    raw: bytes | None = None
    source_label = ""

    if file is not None and file.filename:
        raw = await file.read()
        source_label = f"upload:{file.filename}"
    else:
        target_bucket = bucket.strip() or "kalika_enterprises"
        target_path = path.strip() or "sales-contacts/marketing_list_kalika18.xlsx"
        gcs = GCSStorage(bucket_name=target_bucket)
        if not gcs.available:
            raise HTTPException(status_code=503, detail="GCS is not available")
        raw = gcs.download_blob(target_path)
        source_label = f"gcs://{target_bucket}/{target_path}"

    if not raw:
        raise HTTPException(status_code=404, detail="Marketing workbook not found")

    # Parse all sheets
    sheets_data = _parse_new_workbook(raw)

    imported = updated = skipped = duplicates = duplicate_phones = 0

    # Process each sheet's records
    for sheet_name, rows in sheets_data.items():
        for row in rows:
            company = _clip(row.get("company"), 255)
            contact_name = _clip(row.get("contact_name"), 255)
            phone = _clip(row.get("phone"), 255)
            email = normalize_email(_clip(row.get("email"), 320))[:320]
            call_status = _normalise_call_status(row.get("call_status"))
            requirements = _clip(row.get("requirements"), 100_000)
            category = _clip(row.get("category"), 255)
            source_sheet = _clip(row.get("source_sheet"), 255)

            company_key = _normalise_company_key(company)
            if not company or not company_key:
                skipped += 1
                continue

            phone_digits, phone_key = _normalise_phone(phone)

            values = {
                "contact_name": contact_name if contact_name else "",
                "phone": phone_digits if phone_digits else "",
                "phone_key": phone_key,
                "email": email,
                "category": category if category else "",
                "call_status": call_status if call_status else "",
                "requirements": requirements if requirements else "",
                "source_sheet": source_sheet,
            }

            target, status = _find_or_create_marketing_company(
                db, user.id, company, company_key, phone_digits, phone_key, email, **values
            )

            if status == "imported":
                imported += 1
            elif status == "updated":
                updated += 1
            else:
                skipped += 1

    # Parse and apply call log data
    call_log_rows = []
    if "call log" in sheets_data:
        call_log_rows = sheets_data["call log"]
    elif "daily call log" in sheets_data:
        call_log_rows = sheets_data["daily call log"]

    call_log_days = 0
    if call_log_rows:
        from sales_activity import apply_call_log

        call_log_days = apply_call_log(db, user.id, call_log_rows)

    db.commit()
    invalidate_summary_cache()

    # Collect all source sheets
    all_sheets: list[str] = []
    for rows_list in sheets_data.values():
        for row in rows_list:
            if row.get("source_sheet"):
                all_sheets.append(row["source_sheet"])
    sheets_unique = sorted(set(all_sheets))

    warnings: list[str] = []
    if call_log_rows:
        warnings.append(
            f"Sheet3 daily calling log: {call_log_days} day(s) recorded as real call activity."
        )

    return MarketingImportResult(
        ok=True,
        imported=imported,
        updated=updated,
        skipped=skipped,
        duplicates=duplicates,
        duplicate_phones=duplicate_phones,
        source=source_label,
        sheets=sheets_unique,
        warnings=warnings,
    )


# -------------------------------------------------------------------------- #
# Source info endpoint
# -------------------------------------------------------------------------- #


@router.get("/source-info")
def enhanced_source_info(user: User = Depends(get_current_user)):
    """Report the size and type of the marketing workbook with sheet breakdown."""
    gcs = GCSStorage(bucket_name="kalika_enterprises")
    if not gcs.available or gcs._client is None:
        raise HTTPException(status_code=503, detail="GCS is not available")
    try:
        target_path = "sales-contacts/marketing_list_kalika18.xlsx"
        blob = gcs._client.bucket("kalika_enterprises").blob(target_path)
        if not blob.exists():
            return {"exists": False, "path": target_path}
        blob.reload()
        raw = blob.download_as_bytes()

        from io import BytesIO

        from openpyxl import load_workbook

        workbook = load_workbook(filename=BytesIO(raw), read_only=True, data_only=True)

        sheets_info: list[dict[str, Any]] = []
        for name in workbook.sheetnames:
            sheet = workbook[name]
            row_count = sum(1 for _ in sheet.iter_rows(values_only=True))
            headers = []
            try:
                headers = [_cell(value) for value in next(sheet.iter_rows(values_only=True))]
            except Exception:
                pass
            sheets_info.append(
                {
                    "name": name,
                    "rows": row_count,
                    "headers": headers[:15],
                }
            )
        workbook.close()

        return {
            "exists": True,
            "path": target_path,
            "size_bytes": blob.size,
            "sheets": sheets_info,
            "total_sheets": len(workbook.sheetnames) if workbook else 0,
        }
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"source-info failed: {type(exc).__name__}: {exc}"
        ) from exc


# -------------------------------------------------------------------------- #
# Sync endpoint
# -------------------------------------------------------------------------- #


@router.post("/sync-enhanced")
def sync_enhanced_marketing(
    source: str = Query(default="all"),
    path: str = Query(default=""),
    bucket: str = Query(default=""),
    overwrite: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sync marketing workbook with full sheet analysis."""
    if source not in {"all", "marketing", "customers"}:
        raise HTTPException(status_code=400, detail="Invalid source")

    raw: bytes | None = None
    source_label = ""

    if source == "all" or source == "marketing":
        target_bucket = bucket.strip() or "kalika_enterprises"
        target_path = path.strip() or "sales-contacts/marketing_list_kalika18.xlsx"
        gcs = GCSStorage(bucket_name=target_bucket)
        if not gcs.available:
            raise HTTPException(status_code=503, detail="GCS is not available")
        raw = gcs.download_blob(target_path)
        source_label = f"gcs://{target_bucket}/{target_path}"

    if not raw:
        raise HTTPException(status_code=404, detail="Marketing workbook not found")

    from io import BytesIO

    from openpyxl import load_workbook

    workbook = load_workbook(filename=BytesIO(raw), read_only=True, data_only=True)

    # Parse all sheets using same mappers
    sheet_map = {name.lower(): name for name in workbook.sheetnames}
    sheets_data: dict[str, list[dict[str, Any]]] = {}
    seen_sheets: set[str] = set()

    sheet_mappers = [
        ("company contact", _map_company_contact),
        ("main company list", _map_company_contact),
        ("contact log", _map_company_contact),
        ("call log", _map_call_log),
        ("daily call log", _map_call_log),
        ("requirements", _map_requirements_received),
        ("details sent", _map_details_sent),
        ("whatsapp log", _map_whatsapp_message),
        ("whatsapp messages", _map_whatsapp_message),
        ("quotation sent", _map_quotation_sent),
        ("follow-up list", _map_follow_up_date),
        ("follow up list", _map_follow_up_date),
        ("details shared", _map_details_shared),
        ("customer connections", _map_customer_connections),
        ("dec enquiries", _map_dec_enquiries),
    ]

    for sheet_key, mapper in sheet_mappers:
        sheet_name = sheet_map.get(sheet_key) or sheet_key.strip()
        if not sheet_name or sheet_name in seen_sheets:
            continue
        seen_sheets.add(sheet_name)
        if sheet_name not in workbook.sheetnames:
            continue
        sheet = workbook[sheet_name]
        row_iter = sheet.iter_rows(values_only=True)
        try:
            header_row = next(row_iter)
        except StopIteration:
            continue
        headers = [_cell(value).lower() for value in header_row]
        rows: list[dict[str, Any]] = []
        for row in row_iter:
            record = mapper(headers, row)
            if record:
                record["source_sheet"] = sheet_name
                rows.append(record)
        if rows:
            sheets_data[sheet_name] = rows
    workbook.close()

    # Upsert all rows
    imported, updated, skipped, duplicates, duplicate_phones = _upsert_rows_enhanced(
        db, user.id, sheets_data, source_file=path.strip().split("/")[-1] if path else ""
    )

    db.commit()
    invalidate_summary_cache()

    # Compute call log days
    call_log_rows = sheets_data.get("call log", []) + sheets_data.get("daily call log", [])
    call_log_days = 0
    if call_log_rows:
        from sales_activity import apply_call_log

        call_log_days = apply_call_log(db, user.id, call_log_rows)

    all_sheets: list[str] = []
    for rows_list in sheets_data.values():
        for row in rows_list:
            if row.get("source_sheet"):
                all_sheets.append(row["source_sheet"])
    all_sheets_unique = sorted(set(all_sheets))

    warnings: list[str] = []
    if call_log_rows:
        warnings.append(
            f"Sheet3 daily calling log: {call_log_days} day(s) recorded as real call activity."
        )

    return {
        "ok": True,
        "imported": imported,
        "updated": updated,
        "skipped": skipped,
        "duplicates": duplicates,
        "duplicate_phones": duplicate_phones,
        "source": source_label,
        "sheets": all_sheets_unique,
        "warnings": warnings,
    }


def _upsert_rows_enhanced(
    db: Session,
    user_id: int,
    sheets_data: dict[str, list[dict[str, Any]]],
    *,
    refresh_source_values: bool = False,
    source_file: str = "",
) -> tuple[int, int, int, int, int]:
    """Enhanced safe upsert of workbook rows into marketing_companies table.

    Handles all sheet types from marketing_list_kalika18.xlsx.
    Returns (imported, updated, skipped, duplicates, duplicate_phones).
    """
    imported = updated = skipped = duplicates = duplicate_phones = 0

    existing_rows = db.query(MarketingCompany).filter(MarketingCompany.user_id == user_id).all()
    by_key: dict[str, MarketingCompany] = {row.company_key: row for row in existing_rows}
    by_phone: dict[str, MarketingCompany] = {
        row.phone_key: row for row in existing_rows if row.phone_key
    }
    in_file_by_phone: dict[str, MarketingCompany] = {}
    seen_keys: set[str] = set()
    pending: set[str] = set()

    limits = {
        "phone": 255,
        "email": 320,
        "category": 255,
        "call_status": 255,
        "source_sheet": 255,
        "source_file": 255,
        "requirements": 100_000,
        "next_action": 10_000,
    }

    for sheet_name, rows in sheets_data.items():
        for row in rows:
            company = _clip(row.get("company"), 255)
            company_key = _normalise_company_key(company)
            if not company or not company_key:
                skipped += 1
                continue

            phone, phone_key = _normalise_phone(row.get("phone"))
            email = normalize_email(_clip(row.get("email"), 320))[:320]
            raw_status = _cell(row.get("call_status"))[:255]
            call_status = _normalise_call_status(raw_status)
            requirements = _clip(row.get("requirements"), 100_000)
            category = _clip(row.get("category"), 255)
            contact_name = _clip(row.get("contact_name"), 255)
            source_sheet = _clip(row.get("source_sheet"), 255)

            values = {
                "contact_name": contact_name,
                "phone": phone[: limits["phone"]],
                "phone_key": phone_key,
                "email": email,
                "category": category,
                "call_status": call_status[: limits["call_status"]],
                "raw_call_status": raw_status,
                "address": _clip(row.get("address"), 2000),
                "region": _clip(row.get("region"), 128),
                "details_sent": _clip(row.get("details_sent"), 255),
                "whatsapp_status": _clip(row.get("whatsapp_status"), 128),
                "quotation_status": _clip(row.get("quotation_status"), 128),
                "requirements": requirements,
                "source_sheet": source_sheet,
                "next_action": _clip(row.get("next_action"), limits["next_action"]),
            }

            target = by_key.get(company_key)
            if target is None and phone_key:
                target = by_phone.get(phone_key) or in_file_by_phone.get(phone_key)
                if target is not None:
                    duplicate_phones += 1
                    by_key[company_key] = target
            if target is not None and company_key in seen_keys:
                duplicates += 1
            seen_keys.add(company_key)

            if target is None:
                target = MarketingCompany(
                    user_id=user_id,
                    company=company,
                    company_key=company_key,
                    funnel_stage="awareness",
                    sales_progress="new",
                    next_action=values["next_action"],
                    source_sheet=source_sheet,
                    source_file=source_file,
                    **values,
                )
                db.add(target)
                by_key[company_key] = target
                pending.add(company_key)
                if phone_key:
                    by_phone[phone_key] = target
                    in_file_by_phone[phone_key] = target
                imported += 1
                continue

            if phone_key:
                in_file_by_phone.setdefault(phone_key, target)
                by_phone.setdefault(phone_key, target)

            changed = False
            for field in SOURCE_REFRESH_FIELDS:
                new_value = values.get(field, "")
                if (
                    new_value
                    and (refresh_source_values or not getattr(target, field, ""))
                    and new_value != getattr(target, field, "")
                ):
                    setattr(target, field, new_value)
                    changed = True
            # Provenance + next action only ever filled when empty.
            next_action = _clip(row.get("next_action"), limits["next_action"])
            if next_action and not target.next_action:
                target.next_action = next_action
                changed = True
            source_sheet = _clip(row.get("source_sheet"), 255)
            if source_file and source_file != target.source_file:
                target.source_file = _clip(source_file, 255)
                changed = True
            if refresh_source_values and source_sheet and source_sheet != target.source_sheet:
                target.source_sheet = source_sheet
                target.source_row = int(row.get("source_row") or target.source_row)
                changed = True
            if changed:
                updated += 1
            elif company_key not in pending:
                skipped += 1

            # Log activity transitions
            activity_fields = {
                "funnel_stage",
                "sales_progress",
                "deal_status",
                "follow_up_completed_at",
            }
            changed_field_keys = [k for k in values if k in activity_fields]
            if changed_field_keys:
                from ..sales_activity import record_activity

                record_activity(
                    db,
                    user_id,
                    activity_type="stage",
                    event="stage_change",
                    contact_id=target.id,
                    company_key=target.company_key,
                    channel="crm",
                    outcome=str(next(iter(changed_field_keys))) or "completed",
                    value_inr=float(target.deal_value or 0),
                    detail=f"Imported from {sheet_name}",
                )

    return imported, updated, skipped, duplicates, duplicate_phones
