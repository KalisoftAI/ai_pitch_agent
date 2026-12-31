"""Helpers for Customer Engagement Desk Excel inspection, mapping, validation, and duplicate detection."""

from __future__ import annotations

import hashlib
import io
import json
import re
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any

import openpyxl
from sqlalchemy.orm import Session

from .contact_validation import normalize_email, valid_email, valid_phone
from .models import JourneyEvent, MarketingCompany, SyncRun
from .routers.marketing_companies import (
    _normalise_call_status,
    _normalise_company_key,
    _normalise_phone,
)

TARGET_FIELDS: list[dict[str, str]] = [
    {"key": "company_name", "label": "Company Name", "required": "true"},
    {"key": "contact_person", "label": "Contact Person", "required": "false"},
    {"key": "phone", "label": "Phone / Mobile", "required": "false"},
    {"key": "email", "label": "Email", "required": "false"},
    {"key": "activity_type", "label": "Activity Type", "required": "false"},
    {"key": "activity_date", "label": "Activity Date", "required": "false"},
    {"key": "call_status", "label": "Calling / Engagement Status", "required": "false"},
    {"key": "requirements", "label": "Requirements", "required": "false"},
    {"key": "product_interest", "label": "Product Interest", "required": "false"},
    {"key": "next_follow_up_date", "label": "Next Follow-up Date", "required": "false"},
    {"key": "remarks", "label": "Discussion Notes / Remarks", "required": "false"},
    {"key": "sales_progress", "label": "Sales Progress", "required": "false"},
    {"key": "deal_status", "label": "Deal Status", "required": "false"},
    {"key": "assigned_to", "label": "Assigned Team Member", "required": "false"},
    {"key": "category", "label": "Category", "required": "false"},
    {"key": "region", "label": "Region", "required": "false"},
]

_HEADER_SYNONYMS: dict[str, tuple[str, ...]] = {
    "company_name": (
        "company",
        "company name",
        "party name",
        "account",
        "organization",
        "firm",
        "client",
        "customer",
    ),
    "contact_person": (
        "contact person",
        "person",
        "contact name",
        "name",
        "poc",
        "owner",
        "director",
    ),
    "phone": (
        "phone",
        "mobile",
        "mobile no",
        "phone no",
        "contact no",
        "tel",
        "whatsapp",
        "whatsapp no",
        "number",
    ),
    "email": ("email", "e-mail", "mail", "email id", "email address"),
    "activity_type": ("activity", "activity type", "channel", "interaction"),
    "activity_date": (
        "activity date",
        "date",
        "call date",
        "called on",
        "last activity",
        "updated on",
    ),
    "call_status": (
        "call status",
        "calling status",
        "status",
        "disposition",
        "engagement status",
        "outcome",
    ),
    "requirements": (
        "requirements",
        "requirement",
        "req",
        "needs",
        "spec",
        "specification",
        "product req",
    ),
    "product_interest": ("product interest", "product", "item", "film", "stretch film"),
    "next_follow_up_date": (
        "follow up",
        "follow-up",
        "followup",
        "next follow up",
        "next follow-up",
        "follow up date",
        "callback",
    ),
    "remarks": (
        "remarks",
        "remark",
        "notes",
        "discussion",
        "discussion notes",
        "comment",
        "comments",
        "feedback",
    ),
    "sales_progress": ("sales progress", "progress", "stage", "pipeline stage"),
    "deal_status": ("deal status", "deal", "lead status"),
    "assigned_to": (
        "assigned",
        "assigned to",
        "executive",
        "owner",
        "salesperson",
        "rep",
        "team member",
    ),
    "category": ("category", "industry", "segment", "sector"),
    "region": ("region", "city", "state", "location", "area", "zone"),
}

ACTIVITY_LABEL_TO_TYPE: dict[str, str] = {
    "cold call": "call",
    "follow-up call": "follow_up",
    "followup call": "follow_up",
    "follow up call": "follow_up",
    "whatsapp": "whatsapp",
    "email": "email",
    "catalog shared": "stage",
    "meeting": "follow_up",
    "other": "stage",
}


def compute_sha256(raw_bytes: bytes) -> str:
    return hashlib.sha256(raw_bytes).hexdigest()


def normalize_activity_type(label: str) -> tuple[str, str]:
    """Return (canonical_activity_type, display_label)."""
    cleaned = (label or "").strip()
    if not cleaned:
        return "call", "Cold Call"
    lowered = cleaned.lower()
    if lowered in ACTIVITY_LABEL_TO_TYPE:
        return ACTIVITY_LABEL_TO_TYPE[lowered], cleaned
    if "whatsapp" in lowered:
        return "whatsapp", cleaned
    if "email" in lowered or "mail" in lowered:
        return "email", cleaned
    if "follow" in lowered or "meeting" in lowered:
        return "follow_up", cleaned
    if "catalog" in lowered or "profile" in lowered:
        return "stage", cleaned
    return "call", cleaned


def parse_flexible_date(val: Any) -> str:
    """Parse Excel cell value or date string into ISO YYYY-MM-DD (or empty string if invalid/blank)."""
    if val is None:
        return ""
    if isinstance(val, datetime):
        return val.date().isoformat()
    s = str(val).strip()
    if not s or s.lower() in {"nan", "none", "null", "-", "na", "n/a"}:
        return ""
    # Strip trailing time if ISO-like
    for fmt in (
        "%Y-%m-%d",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%d-%m-%Y",
        "%d/%m/%Y",
        "%d-%m-%y",
        "%d/%m/%y",
        "%d %b %Y",
        "%d %b %y",
        "%d %B %Y",
        "%m/%d/%Y",
    ):
        try:
            return datetime.strptime(s[:19], fmt).date().isoformat()
        except ValueError:
            continue
    return ""


def _read_xlsx_sheets(raw_bytes: bytes) -> dict[str, list[list[Any]]]:
    wb = openpyxl.load_workbook(io.BytesIO(raw_bytes), data_only=True, read_only=True)
    sheets: dict[str, list[list[Any]]] = {}
    try:
        for name in wb.sheetnames:
            ws = wb[name]
            rows: list[list[Any]] = []
            for row in ws.iter_rows(values_only=True):
                if any(cell is not None and str(cell).strip() != "" for cell in row):
                    rows.append(list(row))
            sheets[name] = rows
    finally:
        wb.close()
    return sheets


def _read_xls_sheets(raw_bytes: bytes) -> dict[str, list[list[Any]]]:
    try:
        import xlrd  # type: ignore
    except ImportError as exc:
        raise RuntimeError("xlrd is not installed to parse legacy .xls files") from exc
    book = xlrd.open_workbook(file_contents=raw_bytes)
    sheets: dict[str, list[list[Any]]] = {}
    for name in book.sheet_names():
        sheet = book.sheet_by_name(name)
        rows: list[list[Any]] = []
        for r in range(sheet.nrows):
            row_vals: list[Any] = []
            for c in range(sheet.ncols):
                cell = sheet.cell(r, c)
                if cell.ctype == xlrd.XL_CELL_DATE:
                    dt_tuple = xlrd.xldate_as_tuple(cell.value, book.datemode)
                    row_vals.append(datetime(*dt_tuple[:6]))
                else:
                    row_vals.append(cell.value)
            if any(v is not None and str(v).strip() != "" for v in row_vals):
                rows.append(row_vals)
        sheets[name] = rows
    return sheets


def parse_excel_bytes(raw_bytes: bytes, filename: str = "") -> dict[str, list[list[Any]]]:
    """Detect actual format via magic bytes (handles .xls that are really .xlsx)."""
    if raw_bytes[:4] == b"PK\x03\x04":
        return _read_xlsx_sheets(raw_bytes)
    if raw_bytes[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" or filename.lower().endswith(".xls"):
        try:
            return _read_xls_sheets(raw_bytes)
        except Exception:
            if raw_bytes[:4] == b"PK\x03\x04":
                return _read_xlsx_sheets(raw_bytes)
            raise
    return _read_xlsx_sheets(raw_bytes)


def suggest_column_mapping(headers: list[str]) -> dict[str, str]:
    """Map canonical target field -> source Excel header name."""
    mapping: dict[str, str] = {}
    used_headers: set[str] = set()
    cleaned_headers = [
        (h, re.sub(r"[\s_\-]+", " ", str(h).strip().lower())) for h in headers if str(h).strip()
    ]

    # Exact / strong match pass first
    for field, synonyms in _HEADER_SYNONYMS.items():
        for orig, norm in cleaned_headers:
            if orig in used_headers:
                continue
            if norm in synonyms:
                mapping[field] = orig
                used_headers.add(orig)
                break

    # Substring match pass for remaining fields
    for field, synonyms in _HEADER_SYNONYMS.items():
        if field in mapping:
            continue
        for orig, norm in cleaned_headers:
            if orig in used_headers:
                continue
            if any(syn in norm for syn in synonyms):
                mapping[field] = orig
                used_headers.add(orig)
                break

    return mapping


def extract_rows_from_sheet(
    sheet_rows: list[list[Any]],
) -> tuple[list[str], list[dict[str, Any]]]:
    """Return (headers, list_of_row_dicts) using the first non-empty row as headers."""
    if not sheet_rows:
        return [], []
    raw_headers = [
        str(h).strip() if h is not None else f"Column_{i + 1}" for i, h in enumerate(sheet_rows[0])
    ]
    # Deduplicate header names cleanly
    seen: dict[str, int] = {}
    headers: list[str] = []
    for h in raw_headers:
        base = h or "Column"
        count = seen.get(base, 0) + 1
        seen[base] = count
        headers.append(base if count == 1 else f"{base}_{count}")

    records: list[dict[str, Any]] = []
    for idx, row in enumerate(sheet_rows[1:], start=2):
        rec: dict[str, Any] = {"_row_number": idx}
        has_val = False
        for col_idx, header in enumerate(headers):
            val = row[col_idx] if col_idx < len(row) else None
            if val is not None and str(val).strip() != "":
                has_val = True
            rec[header] = val
        if has_val:
            records.append(rec)
    return headers, records


def build_row_fingerprint(
    company_key: str,
    activity_date: str,
    activity_label: str,
    raw_status: str,
    requirements: str,
) -> str:
    payload = "|".join(
        [
            company_key or "",
            activity_date or datetime.now(timezone.utc).date().isoformat(),
            (activity_label or "").strip().lower(),
            (raw_status or "").strip().lower(),
            (requirements or "").strip().lower()[:120],
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


def _load_company_lookup(
    db: Session,
) -> tuple[
    dict[str, MarketingCompany],
    dict[str, list[MarketingCompany]],
    dict[str, list[MarketingCompany]],
    list[MarketingCompany],
]:
    companies = db.query(MarketingCompany).all()
    by_key: dict[str, MarketingCompany] = {}
    by_phone: dict[str, list[MarketingCompany]] = {}
    by_email: dict[str, list[MarketingCompany]] = {}
    for mc in companies:
        if mc.company_key:
            by_key[mc.company_key] = mc
        if mc.phone_key:
            by_phone.setdefault(mc.phone_key, []).append(mc)
        if mc.email:
            em = normalize_email(mc.email)
            if em:
                by_email.setdefault(em, []).append(mc)
    return by_key, by_phone, by_email, companies


def _fuzzy_company_candidates(
    company_name: str,
    all_companies: list[MarketingCompany],
    limit: int = 3,
) -> list[dict[str, Any]]:
    norm = _normalise_company_key(company_name)
    if not norm or len(norm) < 3:
        return []
    scored: list[tuple[float, MarketingCompany]] = []
    for mc in all_companies:
        if not mc.company_key:
            continue
        ratio = SequenceMatcher(None, norm, mc.company_key).ratio()
        if ratio >= 0.80:
            scored.append((ratio, mc))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [
        {
            "id": mc.id,
            "company_name": mc.company,
            "contact_person": mc.contact_name or "",
            "phone": mc.phone or "",
            "email": mc.email or "",
            "similarity": round(score, 2),
        }
        for score, mc in scored[:limit]
    ]


def inspect_and_validate_rows(
    db: Session,
    user_id: int,
    records: list[dict[str, Any]],
    mapping: dict[str, str],
    file_sha256: str = "",
) -> dict[str, Any]:
    """Validate rows, classify Tier 1/2/3 matches, and detect duplicate file/row uploads."""
    prior_file_run = None
    if file_sha256:
        runs = (
            db.query(SyncRun)
            .filter(SyncRun.job == "customer_engagement_excel_import", SyncRun.status == "ok")
            .order_by(SyncRun.id.desc())
            .limit(50)
            .all()
        )
        for r in runs:
            try:
                det = json.loads(r.detail) if r.detail else {}
            except Exception:
                det = {}
            if det.get("file_sha256") == file_sha256:
                prior_file_run = {
                    "id": r.id,
                    "started_at": r.started_at.isoformat() if r.started_at else None,
                    "filename": det.get("filename", ""),
                    "rows_imported": det.get("activities_logged", 0),
                }
                break

    existing_source_refs: set[str] = {
        row[0]
        for row in db.query(JourneyEvent.source_ref)
        .filter(JourneyEvent.user_id == user_id, JourneyEvent.source_ref != "")
        .all()
    }

    by_key, by_phone, by_email, all_companies = _load_company_lookup(db)

    preview_rows: list[dict[str, Any]] = []
    counts = {
        "total_rows": len(records),
        "valid_rows": 0,
        "invalid_rows": 0,
        "new_companies": 0,
        "exact_matches": 0,
        "same_company_new_contact": 0,
        "ambiguous_matches": 0,
        "duplicate_activities": 0,
    }

    def _get(rec: dict[str, Any], field: str) -> str:
        col = mapping.get(field, "")
        if not col:
            return ""
        val = rec.get(col)
        if val is None:
            return ""
        if isinstance(val, datetime):
            return val.date().isoformat()
        return str(val).strip()

    for rec in records:
        row_num = rec.get("_row_number", 0)
        company_name = _get(rec, "company_name")
        contact_person = _get(rec, "contact_person")
        phone = _get(rec, "phone")
        email = normalize_email(_get(rec, "email"))
        activity_raw = _get(rec, "activity_type") or "Cold Call"
        activity_date_raw = _get(rec, "activity_date")
        activity_date = (
            parse_flexible_date(activity_date_raw) or datetime.now(timezone.utc).date().isoformat()
        )
        call_status_raw = _get(rec, "call_status")
        requirements = _get(rec, "requirements")
        product_interest = _get(rec, "product_interest")
        follow_up_raw = _get(rec, "next_follow_up_date")
        next_follow_up = parse_flexible_date(follow_up_raw)
        remarks = _get(rec, "remarks")
        sales_progress = _get(rec, "sales_progress")
        deal_status = _get(rec, "deal_status")
        assigned_to = _get(rec, "assigned_to")
        category = _get(rec, "category")
        region = _get(rec, "region")

        errors: list[str] = []
        warnings: list[str] = []
        if not company_name:
            errors.append("Missing Company Name")
        if phone and not valid_phone(phone):
            warnings.append("Invalid phone format")
        if email and not valid_email(email):
            warnings.append("Invalid email format")
        if follow_up_raw and not next_follow_up:
            warnings.append(f"Unrecognized follow-up date: {follow_up_raw}")

        company_key = _normalise_company_key(company_name)
        phone_key = _normalise_phone(phone)[1] if phone else ""
        _, activity_label = normalize_activity_type(activity_raw)
        row_fp = build_row_fingerprint(
            company_key, activity_date, activity_label, call_status_raw, requirements
        )
        is_duplicate_activity = row_fp in existing_source_refs

        # Tiered company matching
        match_tier = "new"
        matched_company: dict[str, Any] | None = None
        candidates: list[dict[str, Any]] = []

        if company_key and company_key in by_key:
            mc = by_key[company_key]
            matched_company = {
                "id": mc.id,
                "company_name": mc.company,
                "contact_person": mc.contact_name or "",
                "phone": mc.phone or "",
                "email": mc.email or "",
            }
            if (
                contact_person
                and mc.contact_name
                and contact_person.lower() != mc.contact_name.lower()
            ):
                match_tier = "same_company_new_contact"
            else:
                match_tier = "exact"
        elif phone_key and phone_key in by_phone:
            matches = by_phone[phone_key]
            if len(matches) == 1:
                mc = matches[0]
                matched_company = {
                    "id": mc.id,
                    "company_name": mc.company,
                    "contact_person": mc.contact_name or "",
                    "phone": mc.phone or "",
                    "email": mc.email or "",
                }
                if (
                    company_key
                    and mc.company_key
                    and SequenceMatcher(None, company_key, mc.company_key).ratio() < 0.70
                ):
                    match_tier = "ambiguous"
                    candidates = [matched_company]
                else:
                    match_tier = "exact"
            else:
                match_tier = "ambiguous"
                candidates = [
                    {
                        "id": m.id,
                        "company_name": m.company,
                        "contact_person": m.contact_name or "",
                        "phone": m.phone or "",
                        "email": m.email or "",
                    }
                    for m in matches[:4]
                ]
        elif email and email in by_email:
            matches = by_email[email]
            mc = matches[0]
            matched_company = {
                "id": mc.id,
                "company_name": mc.company,
                "contact_person": mc.contact_name or "",
                "phone": mc.phone or "",
                "email": mc.email or "",
            }
            match_tier = "exact" if len(matches) == 1 else "ambiguous"
            if len(matches) > 1:
                candidates = [
                    {
                        "id": m.id,
                        "company_name": m.company,
                        "contact_person": m.contact_name or "",
                        "phone": m.phone or "",
                        "email": m.email or "",
                    }
                    for m in matches[:4]
                ]
        elif company_name:
            fuzzy = _fuzzy_company_candidates(company_name, all_companies)
            if fuzzy:
                match_tier = "ambiguous"
                candidates = fuzzy

        if errors:
            counts["invalid_rows"] += 1
        else:
            counts["valid_rows"] += 1
            if is_duplicate_activity:
                counts["duplicate_activities"] += 1
            if match_tier == "new":
                counts["new_companies"] += 1
            elif match_tier == "exact":
                counts["exact_matches"] += 1
            elif match_tier == "same_company_new_contact":
                counts["same_company_new_contact"] += 1
            elif match_tier == "ambiguous":
                counts["ambiguous_matches"] += 1

        preview_rows.append(
            {
                "row_number": row_num,
                "row_fingerprint": row_fp,
                "is_duplicate_activity": is_duplicate_activity,
                "errors": errors,
                "warnings": warnings,
                "match_tier": match_tier,
                "matched_company": matched_company,
                "candidates": candidates,
                "normalized": {
                    "company_name": company_name,
                    "contact_person": contact_person,
                    "phone": phone,
                    "email": email,
                    "activity_type": activity_label,
                    "activity_date": activity_date,
                    "call_status": _normalise_call_status(call_status_raw)
                    if call_status_raw
                    else "",
                    "raw_call_status": call_status_raw,
                    "requirements": requirements,
                    "product_interest": product_interest,
                    "next_follow_up_date": next_follow_up,
                    "remarks": remarks,
                    "sales_progress": sales_progress,
                    "deal_status": deal_status,
                    "assigned_to": assigned_to,
                    "category": category,
                    "region": region,
                },
            }
        )

    return {
        "duplicate_file": prior_file_run,
        "counts": counts,
        "rows": preview_rows,
    }
