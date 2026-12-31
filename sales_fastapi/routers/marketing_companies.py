"""Marketing companies from the Kalika workbook.

The marketing workbook at ``sales-metadata/marketing_list_kalika.xlsx`` (in the
``kalika_enterprises`` GCS bucket) holds three overlapping company lists and a
daily-calling-log sheet. This router exposes a single clean view per user so
the workspace can filter, edit requirements and re-import without touching the
``contacts`` table.
"""

from __future__ import annotations

import csv
import itertools
import json
import re
import time
from datetime import date, datetime
from io import BytesIO, StringIO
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
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..contact_validation import normalize_email, valid_email, valid_phone
from ..database import get_db
from ..governance.audit import log_event
from ..models import Campaign, CampaignMessage, Contact, IntegrationSetting, MarketingCompany, User
from ..sales_activity import apply_call_log, invalidate_summary_cache
from ..schemas import (
    MarketingCompanyCreate,
    MarketingCompanyOut,
    MarketingCompanyUpdate,
    MarketingImportResult,
)
from ..security import get_current_user
from ..services import AppDataStore, GCSStorage

router = APIRouter(prefix="/marketing-companies", tags=["marketing"])

DEFAULT_BUCKET = "kalika_enterprises"
DEFAULT_PATH = "sales-contacts/marketing_list_kalika-17-12-26.xlsx"
DEFAULT_CUSTOMERS_PATH = "sales-contacts/customers.csv"

# Canonical call-status values. The workbook stores 30+ free-text spellings;
# normalising at import keeps filters, stats and dashboards consistent.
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

# Columns that only the workbook may refresh. Manual edits, call history, sales
# stages, follow-ups and deal information are never touched by an import.
SOURCE_REFRESH_FIELDS = (
    "phone",
    "phone_key",
    "email",
    "category",
    "call_status",
    "requirements",
    "contact_name",
)

_contacts_cache: tuple[float, list[dict[str, Any]]] | None = None
_CONTACTS_CACHE_TTL = 60


def _stats_store() -> AppDataStore:
    return AppDataStore()


def _invalidate_stats_cache() -> None:
    global _stats_mem
    _stats_mem = None
    try:
        _stats_store().delete("marketing_stats")
    except Exception:
        pass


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

# Legacy free-text values that still appear in older rows; accept them on PATCH
# so existing client data is never rejected.
LEGACY_SALES_PROGRESS = ("contacted", "interested", "quoted", "negotiating")


# ----------------------------------------------------------------- helpers
def _normalise_company_key(value: str) -> str:
    """Stable per-user match key derived from the company name."""
    clean = re.sub(r"\s+", " ", (value or "").strip()).lower()
    clean = re.sub(r"[^a-z0-9 ]+", " ", clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    # Legal-form suffixes differ between sheets for the same account.
    clean = re.sub(r"\b(pvt|private|ltd|limited|llp|inc|co|company)\b", " ", clean)
    return re.sub(r"\s+", " ", clean).strip()[:255]


def _normalise_phone(value: Any) -> tuple[str, str]:
    """Return (display digits, 10-digit match key) for a workbook phone cell.

    Workbook cells hold Excel floats, multiple numbers, ``#ERROR!`` and
    space/hyphen separated Indian numbers. Only the first usable number is kept
    so a row never inherits another company's phone.
    """
    text = _cell(value)
    if not text or text.startswith("#"):
        return "", ""
    first = re.split(r"[,;|\n]| {2,}", text.strip())[0]
    digits = re.sub(r"\D", "", first)
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) < 8:
        return "", ""
    key = digits[-10:] if len(digits) >= 10 else ""
    return digits[:30], key


def _normalise_call_status(value: Any) -> str:
    text = re.sub(r"\s+", " ", _cell(value).lower()).strip()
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


def _parse_workbook(raw: bytes) -> list[dict[str, Any]]:
    """Parse the marketing workbook into a flat list of company rows.

    Supports both the legacy 3-sheet workbook and the expanded 9-sheet
    ``marketing_list_kalika-12-6.xlsx`` workbook. ``Sheet3`` (daily calling log)
    is skipped.
    """
    from openpyxl import load_workbook

    workbook = load_workbook(filename=BytesIO(raw), read_only=True, data_only=True)
    sheet_map = {name.lower(): name for name in workbook.sheetnames}
    sheet_map_stripped = {name.strip().lower(): name for name in workbook.sheetnames}

    out: list[dict[str, Any]] = []

    mappers = (
        ("removed duplicates - mail list", _map_mail_list),
        ("main list ", _map_main_list),
        ("main list", _map_main_list),
        ("new_list", _map_sheet1),
        ("purchase_manager_list", _map_purchase_manager_list),
        ("sheet9", _map_sheet9),
        ("south-region", _map_south_region),
        ("international contacts", _map_international_contacts),
        ("sheet1", _map_sheet1),
        # Sheets that were previously skipped in the 13-sheet workbook.
        ("follow_up list", _map_follow_up_list),
        ("follow_up_list", _map_follow_up_list),
        ("dec enquiries", _map_dec_enquiries),
        ("details sent", _map_details_sent),
    )
    seen_sheets: set[str] = set()
    headerless = {"dec enquiries", "details sent", "follow_up list"}
    for sheet_key, mapper in mappers:
        sheet_name = sheet_map.get(sheet_key) or sheet_map_stripped.get(sheet_key.strip())
        if not sheet_name or sheet_name in seen_sheets:
            continue
        seen_sheets.add(sheet_name)
        sheet = workbook[sheet_name]
        row_iter = sheet.iter_rows(values_only=True)
        try:
            header_row = next(row_iter)
        except StopIteration:
            continue
        is_headerless = sheet_name.strip().lower() in headerless
        headers = [] if is_headerless else [_cell(value).lower() for value in header_row]
        rows = itertools.chain([header_row], row_iter) if is_headerless else row_iter
        for index, row in enumerate(rows, start=1 if is_headerless else 2):
            record = mapper(headers, row)
            if not record:
                continue
            record["source_sheet"] = sheet_name
            record["source_row"] = index
            out.append(record)

    workbook.close()
    return out


def _parse_call_log(raw: bytes) -> list[dict[str, Any]]:
    """Parse ``Sheet3`` (daily calling log) - real aggregate counts, not contacts.

    Columns: Date, Calls, Call answered, Requirements and details sent,
    Quotation sent. Rows for days with no recorded calls are ignored.
    """
    from openpyxl import load_workbook

    workbook = load_workbook(filename=BytesIO(raw), read_only=True, data_only=True)
    name = next((n for n in workbook.sheetnames if n.strip().lower() == "sheet3"), None)
    if not name:
        workbook.close()
        return []

    def number(value: Any) -> int:
        text = _cell(value).lower().replace("calls", "").strip()
        try:
            return int(float(text))
        except (TypeError, ValueError):
            return 0

    def day(value: Any) -> str:
        text = _cell(value)
        if not text:
            return ""
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y", "%d/%m /%Y"):
            try:
                return datetime.strptime(re.sub(r"\s+", " ", text), fmt).date().isoformat()
            except ValueError:
                continue
        return ""

    rows: list[dict[str, Any]] = []
    sheet = workbook[name]
    for index, row in enumerate(sheet.iter_rows(values_only=True), start=1):
        if index == 1:
            continue  # header
        calls = number(_safe(row, 1))
        if not calls or not _safe(row, 0):
            continue
        rows.append(
            {
                "date": day(_safe(row, 0)) or "",
                "calls": calls,
                "answered": number(_safe(row, 2)),
                "requirements_sent": number(_safe(row, 3)),
                "quotations_sent": number(_safe(row, 4)),
                "source_row": index,
            }
        )
    workbook.close()
    return rows


def _parse_customers_csv(raw: bytes) -> list[dict[str, Any]]:
    reader = csv.DictReader(StringIO(raw.decode("utf-8-sig", errors="replace")))
    rows: list[dict[str, Any]] = []
    for index, row in enumerate(reader, start=2):
        values = {str(key or "").strip().lower(): value for key, value in row.items()}

        def first(*keys: str) -> str:
            return next((_cell(values.get(key)) for key in keys if _cell(values.get(key))), "")

        company = first("company", "company name", "customer", "customer name", "account", "name")
        if not company:
            continue
        rows.append(
            {
                "company": company,
                "contact_name": first("contact name", "contact person", "person", "buyer name"),
                "phone": first(
                    "phone", "phone number", "mobile", "contact", "contact no", "contact no."
                ),
                "email": first("email", "email address", "email id", "e-mail"),
                "category": first("category", "segment", "customer type"),
                "call_status": first("call status", "status"),
                "requirements": first("requirements", "requirement", "product", "products"),
                "source_sheet": "customers.csv",
                "source_row": index,
            }
        )
    return rows


def _index(headers: list[str], *candidates: str) -> int:
    for candidate in candidates:
        target = candidate.lower()
        for idx, header in enumerate(headers):
            if header == target:
                return idx
    return -1


def _map_mail_list(headers: list[str], row: tuple) -> dict[str, Any] | None:
    name = _cell(_safe(row, _index(headers, "name")))
    category = _cell(_safe(row, _index(headers, "category")))
    call_status = _cell(_safe(row, _index(headers, "call status")))
    requirements = _cell(_safe(row, _index(headers, "requirements")))
    contact_no = _cell(_safe(row, _index(headers, "contact no.")))
    email = _cell(_safe(row, _index(headers, "email no.")))
    if not name:
        return None
    return {
        "company": name,
        "contact_name": "",
        "phone": contact_no,
        "email": email,
        "category": category or requirements,
        "call_status": call_status,
        "requirements": requirements if requirements != category else "",
    }


def _map_main_list(headers: list[str], row: tuple) -> dict[str, Any] | None:
    name = _cell(_safe(row, _index(headers, "company")))
    if not name:
        return None
    return {
        "company": name,
        "contact_name": _cell(
            _safe(row, _index(headers, "purchase_dept_contact", "contact person"))
        ),
        "phone": _cell(
            _safe(row, _index(headers, "contact", "purchase_dept_contact", "contact no.", "phone"))
        ),
        "email": _cell(_safe(row, _index(headers, "email", "purchase_dept_email"))),
        "category": _cell(_safe(row, _index(headers, "category"))),
        "call_status": _cell(_safe(row, _index(headers, "call status", "call status "))),
        "requirements": _cell(_safe(row, _index(headers, "requirements"))),
    }


def _map_sheet1(headers: list[str], row: tuple) -> dict[str, Any] | None:
    name = _cell(_safe(row, _index(headers, "name")))
    category = _cell(_safe(row, _index(headers, "category", "category ")))
    call_status = _cell(_safe(row, _index(headers, "call status", "call status ")))
    requirements = _cell(_safe(row, _index(headers, "requirements")))
    phone = _cell(_safe(row, _index(headers, "contact no.")))
    email = _cell(_safe(row, _index(headers, "email no.", "email no. ")))
    if not name:
        return None
    return {
        "company": name,
        "contact_name": "",
        "phone": phone,
        "email": email,
        "category": category or requirements,
        "call_status": call_status,
        "requirements": requirements if requirements != category else "",
    }


def _map_purchase_manager_list(headers: list[str], row: tuple) -> dict[str, Any] | None:
    company = _cell(_safe(row, _index(headers, "company name", "company")))
    if not company:
        return None
    contact_name = _cell(
        _safe(row, _index(headers, "purchse manager", "purchase manager", "contact"))
    )
    phone = _cell(_safe(row, _index(headers, "contact no", "contact no.", "phone")))
    location_or_email = _cell(_safe(row, _index(headers, "location", "email")))
    email = location_or_email if "@" in location_or_email else ""
    req = "" if email else location_or_email
    return {
        "company": company,
        "contact_name": contact_name,
        "phone": phone,
        "email": email,
        "category": "Purchase Manager",
        "call_status": "",
        "requirements": f"Location: {req}" if req else "",
    }


def _map_sheet9(headers: list[str], row: tuple) -> dict[str, Any] | None:
    company = _cell(_safe(row, _index(headers, "company name", "company name ", "name")))
    phone = _cell(_safe(row, _index(headers, "contact no.", "contact no. ", "phone")))
    if not company:
        return None
    return {
        "company": company,
        "contact_name": "",
        "phone": phone,
        "email": "",
        "category": "Sheet9",
        "call_status": "",
        "requirements": "",
    }


def _map_south_region(headers: list[str], row: tuple) -> dict[str, Any] | None:
    company = _cell(_safe(row, _index(headers, "company", "company name")))
    if not company:
        return None
    state = _cell(_safe(row, _index(headers, "state")))
    industry = _cell(_safe(row, _index(headers, "industry")))
    priority = _cell(_safe(row, _index(headers, "stretch-film prospect priority")))
    contact = _cell(_safe(row, _index(headers, "public contact")))
    note = _cell(_safe(row, _index(headers, "contact note")))
    email = contact if "@" in contact else ""
    phone = "" if email else contact
    req_parts = [p for p in [state, f"Priority: {priority}" if priority else "", note] if p]
    return {
        "company": company,
        "contact_name": "",
        "phone": phone,
        "email": email,
        "category": industry or "South Region",
        "call_status": "",
        "requirements": " | ".join(req_parts),
    }


def _map_international_contacts(headers: list[str], row: tuple) -> dict[str, Any] | None:
    company = _cell(_safe(row, _index(headers, "company name", "company")))
    if not company:
        return None
    email = _cell(_safe(row, _index(headers, "email id to send", "email")))
    if "no verified" in email.lower():
        email = ""
    phone = _cell(_safe(row, _index(headers, "phone")))
    if phone.startswith("#"):
        phone = ""
    return {
        "company": company,
        "contact_name": "",
        "phone": phone,
        "email": email,
        "category": "International",
        "call_status": _cell(_safe(row, _index(headers, "call"))),
        "requirements": "",
    }


def _map_follow_up_list(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """``Follow_up list`` has no real header row and two differently shaped blocks.

    Block A (mail-list callbacks): company, phone, email, address, ...,
    industry/requirements at 5, notes at 7, call status at 12.
    Block B (Vishal Sir list, from row 8): GSTIN at 0, company at 1, address at
    2, phone at 3, call status / next action at 5.
    """
    first = _cell(_safe(row, 0))
    if re.fullmatch(r"[0-9A-Z]{12,}", first):
        company = _cell(_safe(row, 1))
        if not company or company.lower().startswith("call status"):
            return None
        status = _cell(_safe(row, 5))
        return {
            "company": company,
            "contact_name": "",
            "phone": _cell(_safe(row, 3)),
            "email": "",
            "category": "Follow-up",
            "call_status": status,
            "requirements": _cell(_safe(row, 2)),
            "next_action": status,
        }
    company = first
    if not company or company.lower().startswith("call status"):
        return None
    status = _cell(_safe(row, 12)) or _cell(_safe(row, 6))
    req = " | ".join(p for p in (_cell(_safe(row, 5)), _cell(_safe(row, 7))) if p)
    return {
        "company": company,
        "contact_name": "",
        "phone": _cell(_safe(row, 1)),
        "email": _cell(_safe(row, 2)),
        "category": "Follow-up",
        "call_status": status,
        "requirements": req or _cell(_safe(row, 3)),
        "next_action": _cell(_safe(row, 8)) or status,
    }


def _map_dec_enquiries(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """``dec enquiries`` is a headerless Instagram/WhatsApp enquiry log."""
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


def _map_details_sent(headers: list[str], row: tuple) -> dict[str, Any] | None:
    """``details sent`` is a headerless dispatch log (sr, company, contact, phone)."""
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


def _upsert_rows(
    db: Session,
    user_id: int,
    rows: list[dict[str, Any]],
    *,
    refresh_source_values: bool = False,
    source_file: str = "",
) -> tuple[int, int, int, int, int]:
    """Safe upsert of workbook rows into the existing marketing_companies table.

    Matching order: ``(user_id, company_key)`` then a normalised-phone fallback
    (``phone_key``). Rows repeated across sheets collapse into one company. Only
    source-owned contact fields may change, and only when blank unless the caller
    explicitly opts into ``refresh_source_values``. Funnel stage, sales progress,
    follow-ups, deal data and activity history are never overwritten.

    Returns ``(imported, updated, skipped, duplicates, duplicate_phones)``.
    """
    imported = updated = skipped = duplicates = duplicate_phones = 0

    # One query instead of a SELECT per company (large workbooks otherwise hit
    # the Cloud Run request timeout).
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
        values = {
            "contact_name": _clip(row.get("contact_name"), 255),
            "phone": phone[: limits["phone"]],
            "phone_key": phone_key,
            "email": email,
            "category": _clip(row.get("category"), 255),
            "call_status": call_status[: limits["call_status"]],
            "raw_call_status": raw_status,
            "address": _clip(row.get("address"), 2000),
            "region": _clip(row.get("region"), 128),
            "details_sent": _clip(row.get("details_sent"), 255),
            "whatsapp_status": _clip(row.get("whatsapp_status"), 128),
            "quotation_status": _clip(row.get("quotation_status"), 128),
            "requirements": _clip(row.get("requirements"), limits["requirements"]),
        }

        target = by_key.get(company_key)
        if target is None and phone_key:
            # Fallback 1: same phone already in the database under another name.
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
                next_action=_clip(row.get("next_action"), limits["next_action"]),
                source_sheet=_clip(row.get("source_sheet"), 255),
                source_file=_clip(source_file or row.get("source_file"), 255),
                source_row=int(row.get("source_row") or 0),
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

    return imported, updated, skipped, duplicates, duplicate_phones


# ----------------------------------------------------------------- routes
def _apply_filters(
    query,
    *,
    q: str | None = None,
    category: str | None = None,
    call_status: str | None = None,
    funnel_stage: str | None = None,
    sales_progress: str | None = None,
    region: str | None = None,
    deal_status: str | None = None,
    source_file: str | None = None,
    details_sent: str | None = None,
    quotation_status: str | None = None,
    follow_up_status: str | None = None,
    due_follow_up: bool = False,
    requirements_only: bool = False,
    has_phone: bool = False,
    has_email: bool = False,
    missing_email: bool = False,
    missing_phone: bool = False,
    ids: str | None = None,
    channel: str | None = None,
):
    """Shared filter builder so list/count/ids stay perfectly in sync."""
    if q:
        like = f"%{q}%"
        query = query.filter(
            MarketingCompany.company.ilike(like)
            | MarketingCompany.contact_name.ilike(like)
            | MarketingCompany.email.ilike(like)
            | MarketingCompany.phone.ilike(like)
            | MarketingCompany.requirements.ilike(like)
        )
    if category:
        query = query.filter(MarketingCompany.category.ilike(f"%{category}%"))
    if call_status:
        query = query.filter(
            MarketingCompany.call_status.ilike(f"%{call_status}%")
            | MarketingCompany.raw_call_status.ilike(f"%{call_status}%")
        )
    if funnel_stage:
        query = query.filter(MarketingCompany.funnel_stage == funnel_stage)
    if sales_progress:
        query = query.filter(MarketingCompany.sales_progress == sales_progress)
    if region:
        query = query.filter(MarketingCompany.region.ilike(f"%{region}%"))
    if deal_status:
        query = query.filter(MarketingCompany.deal_status == deal_status)
    if source_file:
        query = query.filter(MarketingCompany.source_file.ilike(f"%{source_file}%"))
    if details_sent:
        query = query.filter(MarketingCompany.details_sent.ilike(f"%{details_sent}%"))
    if quotation_status:
        query = query.filter(MarketingCompany.quotation_status.ilike(f"%{quotation_status}%"))
    if follow_up_status == "due":
        today = datetime.now().date().isoformat()
        query = query.filter(
            MarketingCompany.follow_up_date != "",
            MarketingCompany.follow_up_date <= today,
        )
    elif follow_up_status == "upcoming":
        today = datetime.now().date().isoformat()
        query = query.filter(MarketingCompany.follow_up_date > today)
    elif follow_up_status == "completed":
        query = query.filter(MarketingCompany.follow_up_completed_at != "")
    if due_follow_up:
        query = query.filter(
            MarketingCompany.follow_up_date != "",
            MarketingCompany.follow_up_date <= datetime.now().date().isoformat(),
        )
    if requirements_only:
        query = query.filter(MarketingCompany.requirements != "")
    if has_phone:
        query = query.filter(MarketingCompany.phone != "")
    if has_email:
        query = query.filter(MarketingCompany.email != "")
    if missing_email:
        query = query.filter(MarketingCompany.email == "")
    if missing_phone:
        query = query.filter(MarketingCompany.phone == "")
    if channel == "email":
        query = query.filter(
            MarketingCompany.email != "",
            MarketingCompany.email.like("%@%"),
            MarketingCompany.email.like("%.%"),
            ~MarketingCompany.email.contains(" "),
            ~MarketingCompany.email.contains("\n"),
        )
    elif channel in {"whatsapp", "phone"}:
        query = query.filter(MarketingCompany.phone != "", func.length(MarketingCompany.phone) >= 8)
    elif channel == "both":
        query = query.filter(
            or_(
                func.length(MarketingCompany.phone) >= 8,
                MarketingCompany.email.like("%@%"),
            )
        )
    if ids:
        wanted = {int(part) for part in ids.split(",") if part.strip().isdigit()}
        if not wanted:
            return query.filter(MarketingCompany.id == -1)
        query = query.filter(MarketingCompany.id.in_(wanted))
    return query


def _channel_match(row: MarketingCompany, channel: str | None) -> bool:
    if channel == "email":
        return valid_email(row.email)
    if channel in {"whatsapp", "phone"}:
        return valid_phone(row.phone)
    if channel == "both":
        return valid_email(row.email) or valid_phone(row.phone)
    return True


def _order_for(sort: str):
    return {
        "company": MarketingCompany.company.asc(),
        "follow_up": MarketingCompany.follow_up_date.asc(),
        "progress": MarketingCompany.sales_progress.asc(),
        "category": MarketingCompany.category.asc(),
        "contact": MarketingCompany.contact_name.asc(),
        "updated": MarketingCompany.updated_at.desc(),
    }.get(sort, MarketingCompany.company.asc())


@router.get("", response_model=list[MarketingCompanyOut])
def list_marketing_companies(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    call_status: str | None = Query(default=None),
    funnel_stage: str | None = Query(default=None),
    sales_progress: str | None = Query(default=None),
    due_follow_up: bool = False,
    requirements_only: bool = False,
    has_phone: bool = False,
    has_email: bool = False,
    sort: str = Query(default="company"),
    limit: int = Query(default=25, ge=1, le=250),
    offset: int = Query(default=0, ge=0),
    missing_email: bool = False,
    missing_phone: bool = False,
    ids: str | None = Query(default=None, description="Comma-separated company ids"),
    channel: str | None = Query(default=None, description="email, whatsapp, phone or both"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = _apply_filters(
        db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id),
        q=q,
        category=category,
        call_status=call_status,
        funnel_stage=funnel_stage,
        sales_progress=sales_progress,
        due_follow_up=due_follow_up,
        requirements_only=requirements_only,
        has_phone=has_phone,
        has_email=has_email,
        missing_email=missing_email,
        missing_phone=missing_phone,
        ids=ids,
        channel=channel,
    )
    if channel:
        rows = [
            row for row in query.order_by(_order_for(sort)).all() if _channel_match(row, channel)
        ]
        return rows[offset : offset + limit]
    return query.order_by(_order_for(sort)).offset(offset).limit(limit).all()


@router.get("/count")
def count_marketing_companies(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    call_status: str | None = Query(default=None),
    funnel_stage: str | None = Query(default=None),
    sales_progress: str | None = Query(default=None),
    due_follow_up: bool = False,
    requirements_only: bool = False,
    has_phone: bool = False,
    has_email: bool = False,
    missing_email: bool = False,
    missing_phone: bool = False,
    channel: str | None = Query(default=None, description="email, whatsapp, phone or both"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Filter-aware total (the cached /stats endpoint is global, not filtered)."""
    query = _apply_filters(
        db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id),
        q=q,
        category=category,
        call_status=call_status,
        funnel_stage=funnel_stage,
        sales_progress=sales_progress,
        due_follow_up=due_follow_up,
        requirements_only=requirements_only,
        has_phone=has_phone,
        has_email=has_email,
        missing_email=missing_email,
        missing_phone=missing_phone,
        channel=channel,
    )
    total = sum(_channel_match(row, channel) for row in query.all()) if channel else query.count()
    return {"total": total}


@router.get("/ids")
def marketing_company_ids(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    call_status: str | None = Query(default=None),
    funnel_stage: str | None = Query(default=None),
    sales_progress: str | None = Query(default=None),
    due_follow_up: bool = False,
    requirements_only: bool = False,
    has_phone: bool = False,
    has_email: bool = False,
    missing_email: bool = False,
    missing_phone: bool = False,
    sort: str = Query(default="company"),
    max_ids: int = Query(default=5000, ge=1, le=20000),
    channel: str | None = Query(default=None, description="email, whatsapp, phone or both"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Ids for every contact matching the current filters (select-all support)."""
    query = _apply_filters(
        db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id),
        q=q,
        category=category,
        call_status=call_status,
        funnel_stage=funnel_stage,
        sales_progress=sales_progress,
        due_follow_up=due_follow_up,
        requirements_only=requirements_only,
        has_phone=has_phone,
        has_email=has_email,
        missing_email=missing_email,
        missing_phone=missing_phone,
        channel=channel,
    )
    rows = query.order_by(_order_for(sort)).all()
    if channel:
        rows = [row for row in rows if _channel_match(row, channel)]
    ids = [row.id for row in rows[:max_ids]]
    return {"ids": ids, "truncated": len(rows) > max_ids}


_stats_mem: tuple[float, int, dict[str, Any]] | None = None
_STATS_MEM_TTL = 15


@router.get("/stats")
def marketing_company_stats(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """High-level marketing stats.

    Read order: 15s in-process copy -> GCS ``sales-app-data/marketing_stats.json``
    (<5 min fresh) -> Cloud SQL compute (refreshes the GCS copy). Cuts Cloud SQL
    calls on the busy Outreach view without changing the payload shape.
    """
    global _stats_mem
    now = time.time()
    if _stats_mem and now - _stats_mem[0] < _STATS_MEM_TTL and _stats_mem[1] == user.id:
        return _stats_mem[2]
    try:
        cached = _stats_store().load("marketing_stats", max_age_sec=300)
    except Exception:
        cached = None
    if cached and cached.get("user_id") == user.id and isinstance(cached.get("data"), dict):
        _stats_mem = (now, user.id, cached["data"])
        return cached["data"]
    data = _compute_marketing_stats(db, user)
    try:
        _stats_store().save("marketing_stats", {"user_id": user.id, "data": data})
    except Exception:
        pass
    _stats_mem = (time.time(), user.id, data)
    return data


def _compute_marketing_stats(db: Session, user: User) -> dict[str, Any]:
    base = db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id)

    def group(column):
        rows = (
            base.with_entities(column, func.count(MarketingCompany.id))
            .filter(column != "")
            .group_by(column)
            .all()
        )
        return {(value or "(none)"): count for value, count in rows}

    def domain_group():
        counts: dict[str, int] = {}
        for (email,) in base.with_entities(MarketingCompany.email).all():
            email = (email or "").strip()
            if "@" not in email:
                continue
            domain = email.rsplit("@", 1)[-1].lower().split(",")[0].split(";")[0].strip()
            if domain:
                counts[domain] = counts.get(domain, 0) + 1
        return dict(sorted(counts.items(), key=lambda kv: kv[1], reverse=True))

    return {
        "total": base.count(),
        "with_requirements": base.filter(MarketingCompany.requirements != "").count(),
        "with_phone": base.filter(MarketingCompany.phone != "").count(),
        "with_email": base.filter(MarketingCompany.email != "").count(),
        "by_domain": domain_group(),
        "by_category": group(MarketingCompany.category),
        "by_call_status": group(MarketingCompany.call_status),
        "by_funnel_stage": group(MarketingCompany.funnel_stage),
        "by_sales_progress": group(MarketingCompany.sales_progress),
        "follow_up_due": base.filter(
            MarketingCompany.follow_up_date != "",
            MarketingCompany.follow_up_date <= datetime.now().date().isoformat(),
        ).count(),
        "by_source": group(MarketingCompany.source_sheet),
    }


_activity_cache: dict[int, tuple[float, list]] = {}
_ACTIVITY_TTL = 45


@router.get("/activity")
def marketing_company_activity(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Per-contact mail/campaign activity: sent, opened/viewed, failed, last touch.

    Memoised for 45s per user (campaign detail view stays live); avoids a
    repeated campaign_messages scan on burst outreach loads -> fewer Cloud SQL reads.
    """
    now = time.time()
    cached = _activity_cache.get(user.id)
    if cached and now - cached[0] < _ACTIVITY_TTL:
        return cached[1]
    result = _compute_activity(db, user)
    _activity_cache[user.id] = (now, result)
    return result


def _compute_activity(db: Session, user: User) -> list:
    rows = (
        db.query(CampaignMessage, Campaign.name, Campaign.channel, Campaign.created_at)
        .join(Campaign, Campaign.id == CampaignMessage.campaign_id)
        .filter(
            Campaign.user_id == user.id,
            CampaignMessage.user_id == user.id,
            CampaignMessage.contact_id != 0,
        )
        .order_by(CampaignMessage.id.desc())
        .all()
    )
    activity: dict[int, dict[str, Any]] = {}
    for message, campaign_name, channel, created_at in rows:
        item = activity.setdefault(
            message.contact_id,
            {
                "contact_id": message.contact_id,
                "sent": 0,
                "opened": 0,
                "failed": 0,
                "queued": 0,
                "last_status": "",
                "last_channel": "",
                "last_campaign": "",
                "last_subject": "",
                "last_sent_at": "",
                "last_opened_at": "",
                "last_touch_at": "",
            },
        )
        status = (message.status or "").lower()
        if status in {"sent", "opened"}:
            item["sent"] += 1
        if status == "opened":
            item["opened"] += 1
        if status == "failed":
            item["failed"] += 1
        if status in {"pending_review", "approved", "queued"}:
            item["queued"] += 1
        if not item["last_status"]:
            item["last_status"] = status
            item["last_channel"] = channel or ""
            item["last_campaign"] = campaign_name or ""
            item["last_subject"] = message.rendered_subject or ""
            item["last_sent_at"] = str(message.sent_at or "")
            item["last_touch_at"] = str(message.sent_at or created_at or "")
        if message.opened_at and not item["last_opened_at"]:
            item["last_opened_at"] = str(message.opened_at)
    return list(activity.values())


@router.post("/normalize-emails")
def normalize_contact_emails(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(MarketingCompany)
        .filter(MarketingCompany.user_id == user.id, MarketingCompany.email != "")
        .all()
    )
    normalized = 0
    for row in rows:
        cleaned = normalize_email(row.email)[:320]
        if cleaned != row.email:
            row.email = cleaned
            normalized += 1
    if normalized:
        db.commit()
    return {
        "scanned": len(rows),
        "normalized": normalized,
        "verification_changed": 0,
        "message": "Syntax normalization only; no email verification state was changed.",
    }


@router.patch("/{company_id}", response_model=MarketingCompanyOut)
def update_marketing_company(
    company_id: int,
    payload: MarketingCompanyUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(MarketingCompany).filter(MarketingCompany.id == company_id)
    if user.role != "admin":
        q = q.filter(MarketingCompany.user_id == user.id)
    company = q.first()
    if company is None:
        raise HTTPException(status_code=404, detail="Marketing company not found")
    changed = payload.model_dump(exclude_unset=True)
    for field, value in changed.items():
        if field == "funnel_stage" and value not in FUNNEL_STAGES:
            raise HTTPException(status_code=422, detail="Invalid funnel stage")
        if field == "sales_progress" and value not in (*SALES_PROGRESS, *LEGACY_SALES_PROGRESS):
            raise HTTPException(status_code=422, detail="Invalid sales progress")
        if field == "deal_status" and value and value not in ("won", "lost", "open"):
            raise HTTPException(status_code=422, detail="Deal status must be won, lost or open")
        if field in ("follow_up_date", "closing_date", "follow_up_completed_at"):
            if value and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise HTTPException(status_code=422, detail=f"{field} must use YYYY-MM-DD")
            if value:
                try:
                    date.fromisoformat(value)
                except ValueError as exc:
                    raise HTTPException(
                        status_code=422, detail=f"{field} must be a valid date"
                    ) from exc
        if field == "deal_value":
            setattr(company, field, float(value or 0))
            continue
        if field == "email":
            value = normalize_email(value)
        if field == "phone":
            phone, phone_key = _normalise_phone(value)
            company.phone_key = phone_key
            value = phone or (value or "")
        if field == "call_status":
            if not getattr(company, "raw_call_status", "") and value:
                company.raw_call_status = str(value).strip()[:255]
            value = _normalise_call_status(value)
        if field == "company":
            value = (value or "").strip()
            new_key = _normalise_company_key(value)
            if not new_key:
                raise HTTPException(status_code=422, detail="Company name is required")
            collision = (
                db.query(MarketingCompany)
                .filter(
                    MarketingCompany.user_id == user.id,
                    MarketingCompany.company_key == new_key,
                    MarketingCompany.id != company.id,
                )
                .first()
            )
            if collision is not None:
                raise HTTPException(
                    status_code=409, detail="A company with this name already exists"
                )
            company.company_key = new_key
        setattr(company, field, value if value is not None else "")

    # Log real stage / deal / follow-up transitions onto the activity index.
    activity_fields = {"funnel_stage", "sales_progress", "deal_status", "follow_up_completed_at"}
    if activity_fields & set(changed):
        from ..sales_activity import record_activity

        record_activity(
            db,
            user.id,
            activity_type="deal" if "deal_status" in changed else "stage",
            event="stage_change" if "deal_status" not in changed else "deal_stage_change",
            contact_id=company.id,
            company_key=company.company_key,
            channel="crm",
            outcome=str(
                changed.get("deal_status")
                or changed.get("sales_progress")
                or changed.get("funnel_stage")
                or "completed"
            ),
            value_inr=float(company.deal_value or 0),
            detail=f"Updated {', '.join(sorted(activity_fields & set(changed)))}",
        )
    log_event(
        db,
        action="marketing_company.update",
        actor_user_id=user.id,
        resource_type="marketing_company",
        resource_id=str(company.id),
        tenant_id=user.domain,
        detail={"fields": sorted(changed)},
    )
    db.commit()
    db.refresh(company)
    _invalidate_stats_cache()
    invalidate_summary_cache()
    return company


@router.get("/check-duplicate")
def check_marketing_duplicate(
    company: str = Query(default=""),
    phone: str = Query(default=""),
    email: str = Query(default=""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Check normalized company, phone, and email across marketing_companies, contacts, and unified sources."""
    from ..unified_contacts import _norm_name_key, _norm_phone_10, build_unified_contacts

    ckey = _normalise_company_key(company)
    _, pkey = _normalise_phone(phone)
    p10 = _norm_phone_10(phone)
    em = normalize_email(email)
    matches: list[dict[str, Any]] = []
    seen: set[str] = set()

    if ckey or pkey or em:
        for mc in db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id).all():
            reasons = []
            if ckey and mc.company_key == ckey:
                reasons.append("company")
            if pkey and mc.phone_key == pkey:
                reasons.append("phone")
            if em and mc.email and normalize_email(mc.email) == em:
                reasons.append("email")
            if reasons:
                key = f"marketing:{mc.id}"
                seen.add(key)
                matches.append(
                    {
                        "id": mc.id,
                        "source_table": "marketing_companies",
                        "company": mc.company,
                        "contact_name": mc.contact_name,
                        "phone": mc.phone,
                        "email": mc.email,
                        "matched_on": reasons,
                    }
                )

        for c in db.query(Contact).all():
            reasons = []
            if ckey and _norm_name_key(c.company) == ckey:
                reasons.append("company")
            if p10 and _norm_phone_10(c.phone) == p10:
                reasons.append("phone")
            if (
                em
                and c.email
                and not c.email.endswith("@placeholder.local")
                and normalize_email(c.email) == em
            ):
                reasons.append("email")
            if reasons:
                key = f"contact:{c.id}"
                seen.add(key)
                matches.append(
                    {
                        "id": c.id,
                        "source_table": "contacts",
                        "company": c.company,
                        "contact_name": c.name,
                        "phone": c.phone,
                        "email": c.email,
                        "matched_on": reasons,
                    }
                )

        if ckey or p10 or em:
            uni = build_unified_contacts(db, user, view="all", limit=5000, offset=0)
            for item in uni["items"]:
                if item["original_id"] in seen:
                    continue
                reasons = []
                if ckey and _norm_name_key(item.get("company_name")) == ckey:
                    reasons.append("company")
                if p10 and _norm_phone_10(item.get("phone")) == p10:
                    reasons.append("phone")
                if em and item.get("email") and normalize_email(item["email"]) == em:
                    reasons.append("email")
                if reasons:
                    matches.append(
                        {
                            "id": item["original_id"],
                            "source_table": ",".join(item.get("linked_sources") or []),
                            "company": item.get("company_name") or "",
                            "contact_name": item.get("person_name") or "",
                            "phone": item.get("phone") or "",
                            "email": item.get("email") or "",
                            "matched_on": reasons,
                        }
                    )

    return {"duplicate": bool(matches), "matches": matches[:10]}


@router.post("", response_model=MarketingCompanyOut, status_code=201)
def create_marketing_company(
    payload: MarketingCompanyCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.funnel_stage not in FUNNEL_STAGES:
        raise HTTPException(status_code=422, detail="Invalid funnel stage")
    if payload.sales_progress not in SALES_PROGRESS:
        raise HTTPException(status_code=422, detail="Invalid sales progress")
    if payload.follow_up_date and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", payload.follow_up_date):
        raise HTTPException(status_code=422, detail="Follow-up date must use YYYY-MM-DD")
    company_key = _normalise_company_key(payload.company)
    if not company_key:
        raise HTTPException(status_code=422, detail="Company name is required")
    phone, phone_key = _normalise_phone(payload.phone)
    existing = (
        db.query(MarketingCompany)
        .filter(MarketingCompany.user_id == user.id, MarketingCompany.company_key == company_key)
        .first()
    )
    if existing is None and phone_key:
        existing = (
            db.query(MarketingCompany)
            .filter(MarketingCompany.user_id == user.id, MarketingCompany.phone_key == phone_key)
            .first()
        )
    if existing is not None:
        raise HTTPException(
            status_code=409, detail="A company with this name or phone already exists"
        )

    raw_status = (payload.call_status or "").strip()[:255]
    company = MarketingCompany(
        user_id=user.id,
        company=payload.company.strip(),
        company_key=company_key,
        contact_name=payload.contact_name.strip(),
        phone=phone or payload.phone.strip(),
        phone_key=phone_key,
        email=normalize_email(payload.email),
        category=payload.category.strip(),
        call_status=_normalise_call_status(raw_status),
        raw_call_status=raw_status,
        requirements=payload.requirements.strip(),
        segment=payload.segment.strip(),
        funnel_stage=payload.funnel_stage or "awareness",
        sales_progress=payload.sales_progress or "new",
        next_action=payload.next_action.strip(),
        follow_up_date=payload.follow_up_date or "",
        source_sheet="manual",
    )
    db.add(company)
    db.commit()
    db.refresh(company)
    log_event(
        db,
        action="marketing_company.create",
        actor_user_id=user.id,
        resource_type="marketing_company",
        resource_id=str(company.id),
        tenant_id=user.domain,
        detail={"company": company.company},
    )
    invalidate_summary_cache()
    return company


@router.post("/import", response_model=MarketingImportResult)
async def import_marketing_companies(
    request: Request,
    file: UploadFile | None = File(default=None),
    bucket: str = Form(default=""),
    path: str = Form(default=""),
    preview: bool = Form(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import the marketing workbook into the per-user marketing table.

    The default source is ``kalika_enterprises/sales-metadata/marketing_list_kalika.xlsx``.
    Attach a local workbook via ``file`` or override the GCS path with ``path``
    (and optional ``bucket``).
    """
    raw: bytes | None = None
    source_label = ""

    if file is not None and file.filename:
        raw = await file.read()
        source_label = f"upload:{file.filename}"
    else:
        target_bucket = bucket.strip() or DEFAULT_BUCKET
        target_path = path.strip() or DEFAULT_PATH
        gcs = GCSStorage(bucket_name=target_bucket)
        if not gcs.available:
            raise HTTPException(status_code=503, detail="GCS is not available")
        raw = gcs.download_blob(target_path)
        source_label = f"gcs://{target_bucket}/{target_path}"

    if not raw:
        raise HTTPException(status_code=404, detail="Marketing workbook not found")

    file_name = ""
    if file is not None and file.filename:
        file_name = file.filename.split("/")[-1]
    elif path.strip():
        file_name = path.strip().split("/")[-1]

    rows = _parse_workbook(raw)
    imported, updated, skipped, duplicates, duplicate_phones = _upsert_rows(
        db, user.id, rows, source_file=file_name
    )
    call_log_rows = _parse_call_log(raw)
    if preview:
        db.rollback()
        sheets = sorted(
            {(row.get("source_sheet") or "") for row in rows if row.get("source_sheet")}
        )
        return MarketingImportResult(
            ok=True,
            imported=imported,
            updated=updated,
            skipped=skipped,
            duplicates=duplicates,
            duplicate_phones=duplicate_phones,
            source=f"preview:{source_label}",
            sheets=sheets,
            warnings=["Preview mode: no database or GCS changes were committed."],
        )
    call_log_days = apply_call_log(db, user.id, call_log_rows)
    db.commit()

    # Keep uploaded workbooks in the same GCS folder so tiles show everything.
    if file is not None and raw and file_name:
        try:
            store = GCSStorage(bucket_name=DEFAULT_BUCKET)
            if store.available:
                store.upload_bytes(f"sales-contacts/{file_name}", raw)
        except Exception:
            pass
    _invalidate_stats_cache()
    invalidate_summary_cache()

    sheets = sorted({(row.get("source_sheet") or "") for row in rows if row.get("source_sheet")})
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
        sheets=sheets,
        warnings=warnings,
    )


@router.get("/source-info")
def marketing_source_info(user: User = Depends(get_current_user)):
    """Report the size and type of the default marketing workbook."""
    gcs = GCSStorage(bucket_name=DEFAULT_BUCKET)
    if not gcs.available or gcs._client is None:
        raise HTTPException(status_code=503, detail="GCS is not available")
    try:
        blob = gcs._client.bucket(DEFAULT_BUCKET).blob(DEFAULT_PATH)
        if not blob.exists():
            return {"exists": False, "path": DEFAULT_PATH}
        blob.reload()
        return {
            "exists": True,
            "path": DEFAULT_PATH,
            "size_bytes": blob.size,
            "size_mb": round((blob.size or 0) / (1024 * 1024), 2),
            "content_type": blob.content_type,
            "updated": str(blob.updated),
        }
    except Exception as exc:  # pragma: no cover - diagnostics
        raise HTTPException(
            status_code=500, detail=f"source-info failed: {type(exc).__name__}: {exc}"
        ) from exc


@router.post("/sync")
def sync_marketing_companies(
    source: str = Query(default="all"),
    path: str = Query(default=""),
    bucket: str = Query(default=""),
    overwrite: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sync the latest marketing workbook and/or customers CSV from GCS.

    Safe by default: only blank source-owned fields are filled, so manually
    updated contacts, call history, stages, follow-ups and deals survive.
    Pass ``overwrite=true`` explicitly to refresh source-owned fields.
    """
    if source not in {"all", "marketing", "customers"}:
        raise HTTPException(status_code=400, detail="Source must be all, marketing, or customers")
    target_bucket = (bucket or "").strip() or DEFAULT_BUCKET
    gcs = GCSStorage(bucket_name=target_bucket)
    if not gcs.available:
        raise HTTPException(status_code=503, detail="GCS is not available")

    custom_path = (path or "").strip()
    paths = []
    if custom_path:
        parser = _parse_customers_csv if custom_path.lower().endswith(".csv") else _parse_workbook
        paths.append((custom_path, parser))
        source = "custom"
    else:
        if source in {"all", "marketing"}:
            paths.append((DEFAULT_PATH, _parse_workbook))
        if source in {"all", "customers"}:
            paths.append((DEFAULT_CUSTOMERS_PATH, _parse_customers_csv))
    rows: list[dict[str, Any]] = []
    synced_sources: list[str] = []
    per_source: list[tuple[str, list[dict[str, Any]]]] = []
    errors: list[str] = []
    for item_path, parser in paths:
        raw = gcs.download_blob(item_path)
        if not raw:
            errors.append(f"Source not found: {item_path}")
            continue
        try:
            parsed_rows = parser(raw)
            rows.extend(parsed_rows)
            per_source.append((item_path.split("/")[-1], parsed_rows))
            synced_sources.append(item_path)
        except Exception as exc:
            errors.append(f"Parse failed for {item_path}: {type(exc).__name__}")
    if not synced_sources:
        raise HTTPException(status_code=404, detail="; ".join(errors) or "No GCS sources found")

    try:
        imported = updated = skipped = duplicates = duplicate_phones = 0
        for file_name, file_rows in per_source:
            i2, u2, s2, d2, p2 = _upsert_rows(
                db,
                user.id,
                file_rows,
                refresh_source_values=overwrite,
                source_file=file_name,
            )
            imported += i2
            updated += u2
            skipped += s2
            duplicates += d2
            duplicate_phones += p2
        # Sheet3 daily calling log (real call counts) is mirrored once per sync.
        call_log_days = 0
        for item_path in synced_sources:
            if item_path.lower().endswith(".csv"):
                continue
            raw = gcs.download_blob(item_path)
            if raw:
                try:
                    call_log_days += apply_call_log(db, user.id, _parse_call_log(raw))
                except Exception as exc:  # pragma: no cover - call log is best effort
                    errors.append(f"Call log failed for {item_path}: {type(exc).__name__}")
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"db failed: {type(exc).__name__}: {exc}",
        ) from exc
    _invalidate_stats_cache()
    invalidate_summary_cache()

    return {
        "ok": True,
        "imported": imported,
        "updated": updated,
        "skipped": skipped,
        "duplicates": duplicates,
        "duplicate_phones": duplicate_phones,
        "call_log_days": call_log_days,
        "rows_parsed": len(rows),
        "sources": [f"gs://{target_bucket}/{item_path}" for item_path in synced_sources],
        "warnings": errors,
    }


@router.get("/sources")
def marketing_sources(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """File tiles for ``gs://kalika_enterprises/sales-contacts/`` + sync status.

    Lists workbooks/CSVs in the folder (60s in-process GCS listing cache),
    merges per-file row counts already in Cloud SQL to mark processed tiles,
    and includes locally-synced files no longer listed in GCS.
    """
    global _contacts_cache
    now = time.time()
    if _contacts_cache and now - _contacts_cache[0] < _CONTACTS_CACHE_TTL:
        files = _contacts_cache[1]
    else:
        gcs = GCSStorage(bucket_name=DEFAULT_BUCKET)
        files = gcs.list_blobs(prefix="sales-contacts/", suffixes=(".xlsx", ".xls", ".csv"))
        _contacts_cache = (now, files)

    counts = {
        (name or ""): int(num)
        for name, num in (
            db.query(MarketingCompany.source_file, func.count(MarketingCompany.id))
            .filter(MarketingCompany.user_id == user.id)
            .group_by(MarketingCompany.source_file)
            .all()
        )
    }
    seen: set[str] = set()
    items: list[dict[str, Any]] = []
    for entry in files:
        name = str(entry.get("name") or "")
        base = name.split("/")[-1]
        if not base:
            continue
        seen.add(base)
        rows_db = counts.get(base, 0)
        items.append(
            {
                "path": name,
                "file": base,
                "short": base.rsplit(".", 1)[0][:44],
                "ext": base.rsplit(".", 1)[-1].lower() if "." in base else "",
                "size_mb": round((entry.get("size") or 0) / (1024 * 1024), 2),
                "updated": str(entry.get("updated") or "")[:10],
                "rows_in_db": rows_db,
                "processed": rows_db > 0,
                "in_gcs": True,
            }
        )
    for base, rows_db in counts.items():
        if base and base not in seen:
            items.append(
                {
                    "path": "",
                    "file": base,
                    "short": base.rsplit(".", 1)[0][:44],
                    "ext": base.rsplit(".", 1)[-1].lower() if "." in base else "",
                    "size_mb": 0,
                    "updated": "",
                    "rows_in_db": rows_db,
                    "processed": True,
                    "in_gcs": False,
                }
            )
    items.sort(key=lambda x: (not x["processed"], x["file"].lower()))
    return {"folder": f"gs://{DEFAULT_BUCKET}/sales-contacts/", "items": items}


# ---------------------------------------------------------------------------
# Duplicate detection + saved segments (real data, no schema changes)
# ---------------------------------------------------------------------------


@router.get("/duplicates")
def duplicate_contacts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Contact rows that repeat by email, phone or company-name (grounded counts)."""

    rows = db.query(MarketingCompany).filter(MarketingCompany.user_id == user.id).all()
    by_email: dict[str, list[int]] = {}
    by_phone: dict[str, list[int]] = {}
    by_company: dict[str, list[int]] = {}
    for r in rows:
        email = normalize_email(r.email)
        if email:
            by_email.setdefault(email, []).append(r.id)
        digits = re.sub(r"\D", "", r.phone or "")
        if len(digits) >= 7:
            by_phone.setdefault(digits[-10:], []).append(r.id)
        key = (r.company_key or "").strip().lower()
        if key:
            by_company.setdefault(key, []).append(r.id)

    def groups(mapping):
        return [{"ids": ids, "count": len(ids)} for ids in mapping.values() if len(ids) > 1]

    return {
        "by_email": groups(by_email),
        "by_phone": groups(by_phone),
        "by_company": groups(by_company),
        "total_duplicate_rows": len(
            {i for g in groups(by_email) + groups(by_phone) + groups(by_company) for i in g["ids"]}
        ),
    }


class SegmentIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    filters: dict = Field(default_factory=dict)


def _segments_key(user_id: int) -> str:
    return f"outreach_segments_{user_id}"


@router.get("/segments")
def list_segments(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Saved contact segments (persisted in the existing integration_settings table)."""
    row = (
        db.query(IntegrationSetting)
        .filter(IntegrationSetting.key == _segments_key(user.id))
        .first()
    )
    if row is None:
        return {"segments": []}
    try:
        return {"segments": json.loads(row.value or "[]")}
    except json.JSONDecodeError:
        return {"segments": []}


@router.post("/segments", status_code=201)
def save_segment(
    payload: SegmentIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(IntegrationSetting)
        .filter(IntegrationSetting.key == _segments_key(user.id))
        .first()
    )
    try:
        items = json.loads(row.value) if row and row.value else []
    except json.JSONDecodeError:
        items = []
    items = [s for s in items if s.get("name") != payload.name]
    items.append(
        {"name": payload.name, "filters": payload.filters, "saved_at": datetime.now().isoformat()}
    )
    items = items[-20:]
    if row is None:
        row = IntegrationSetting(key=_segments_key(user.id), value=json.dumps(items))
        db.add(row)
    else:
        row.value = json.dumps(items)
    db.commit()
    return {"segments": items}


@router.delete("/segments/{name}")
def delete_segment(
    name: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(IntegrationSetting)
        .filter(IntegrationSetting.key == _segments_key(user.id))
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="No saved segments")
    try:
        items = json.loads(row.value or "[]")
    except json.JSONDecodeError:
        items = []
    items = [s for s in items if s.get("name") != name]
    row.value = json.dumps(items)
    db.commit()
    return {"segments": items}
