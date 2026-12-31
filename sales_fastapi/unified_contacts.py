"""Unified Contact Directory & Dashboard KPIs across existing tables.

Aggregates contacts from:
  - ``contacts`` (Directory Contacts)
  - ``marketing_companies`` (Marketing Contacts)
  - ``erp_orders`` / ``erp_dispatch`` (ERP Customers)
  - ``tally_sales`` (Tally Customers)
  - ``whatsapp_messages`` / ``outreach_whatsapp_messages`` (WhatsApp Contacts)

No duplicate master table is created; records are deduplicated in-memory by
normalized phone (last 10 digits), email, and normalized company/name so
overlapping sources link cleanly into a single entry with ``linked_sources``.
"""

from __future__ import annotations

import re
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from .contact_validation import normalize_email
from .models import (
    Contact,
    ErpDispatch,
    ErpOrder,
    MarketingCompany,
    OutreachWhatsAppMessage,
    TallySale,
    User,
    WhatsAppMessage,
)


def _norm_phone_10(value: str | None) -> str:
    digits = re.sub(r"\D+", "", str(value or ""))
    if len(digits) >= 10:
        return digits[-10:]
    return digits if len(digits) >= 7 else ""


def _norm_name_key(value: str | None) -> str:
    text = re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()
    return text


def _is_imported_source(source: str | None) -> bool:
    s = (source or "").strip().lower()
    return s in {
        "upload",
        "gcs",
        "import",
        "csv",
        "xlsx",
        "vcf",
        "workbook",
        "historical",
        "historical_graph",
    }


def _is_placeholder_email(email: str | None) -> bool:
    em = (email or "").strip().lower()
    return not em or em.endswith("@placeholder.local") or em.endswith("@historical.local")


def _is_recent(dt: datetime | None, cutoff: datetime) -> bool:
    if dt is None:
        return False
    naive = dt.replace(tzinfo=None) if dt.tzinfo else dt
    return naive >= cutoff


def _add_source(entry: dict[str, Any], source_system: str) -> None:
    if source_system not in entry["linked_sources"]:
        entry["linked_sources"].append(source_system)


def _merge_field(entry: dict[str, Any], field: str, value: Any) -> None:
    val = str(value or "").strip()
    if val and not entry.get(field):
        entry[field] = val


_UNIFIED_CACHE: dict[tuple, tuple[float, list[dict[str, Any]], dict[str, Any]]] = {}
_UNIFIED_CACHE_LOCK = threading.Lock()
_UNIFIED_CACHE_TTL = 60.0


def invalidate_unified_cache() -> None:
    with _UNIFIED_CACHE_LOCK:
        _UNIFIED_CACHE.clear()


def _dataset_cache_key(db: Session, user: User) -> tuple:
    bind_url = str(getattr(db.get_bind(), "url", "default"))
    c_cnt = db.query(func.count(Contact.id)).scalar() or 0
    mc_cnt = db.query(func.count(MarketingCompany.id)).scalar() or 0
    erp_cnt = db.query(func.count(ErpOrder.id)).scalar() or 0
    tally_cnt = db.query(func.count(TallySale.id)).scalar() or 0
    return (getattr(user, "id", 0), bind_url, c_cnt, mc_cnt, erp_cnt, tally_cnt)


def build_unified_contacts(
    db: Session,
    user: User,
    *,
    view: str = "all",
    q: str = "",
    category: str = "",
    region: str = "",
    call_status: str = "",
    source_file: str = "",
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    """Return deduplicated unified contacts plus exact source-wise KPIs."""
    cache_key = _dataset_cache_key(db, user)
    now_mono = time.monotonic()
    with _UNIFIED_CACHE_LOCK:
        cached = _UNIFIED_CACHE.get(cache_key)
        if cached and (now_mono - cached[0]) < _UNIFIED_CACHE_TTL:
            records, stats = cached[1], cached[2]
        else:
            records, stats = None, None  # type: ignore[assignment]

    if records is None:
        records, stats = _compute_unified_dataset(db, user)
        with _UNIFIED_CACHE_LOCK:
            _UNIFIED_CACHE[cache_key] = (time.monotonic(), records, stats)

    # Filter by requested view
    view_key = (view or "all").strip().lower()
    if view_key == "marketing":
        filtered = [r for r in records if "marketing" in r["linked_sources"]]
    elif view_key == "directory":
        filtered = [r for r in records if "directory" in r["linked_sources"]]
    elif view_key == "erp":
        filtered = [r for r in records if "erp" in r["linked_sources"]]
    elif view_key == "tally":
        filtered = [r for r in records if "tally" in r["linked_sources"]]
    elif view_key == "whatsapp":
        filtered = [
            r for r in records if "whatsapp" in r["linked_sources"] or bool(r["whatsapp_number"])
        ]
    elif view_key == "imported":
        filtered = [r for r in records if r["is_imported"]]
    elif view_key == "active_customers":
        filtered = [r for r in records if r["is_active_customer"]]
    elif view_key == "recent":
        filtered = [r for r in records if r["is_recent"]]
    elif view_key == "pending_review":
        filtered = [r for r in records if r["pending_review"]]
    else:
        filtered = records

    if q.strip():
        needle = q.strip().lower()
        filtered = [
            r
            for r in filtered
            if needle in r["company_name"].lower()
            or needle in r["person_name"].lower()
            or needle in r["phone"].lower()
            or needle in r["email"].lower()
            or needle in r["category"].lower()
            or needle in r["source_file"].lower()
        ]
    if category.strip():
        cat = category.strip().lower()
        filtered = [r for r in filtered if cat in r["category"].lower()]
    if region.strip():
        reg = region.strip().lower()
        filtered = [r for r in filtered if reg in r["region"].lower()]
    if call_status.strip():
        cs = call_status.strip().lower()
        filtered = [
            r
            for r in filtered
            if cs in r["contact_status"].lower() or cs in r["raw_call_status"].lower()
        ]
    if source_file.strip():
        sf = source_file.strip().lower()
        filtered = [r for r in filtered if sf in r["source_file"].lower()]

    total_filtered = len(filtered)
    sliced = filtered[offset : offset + limit]
    return {
        "view": view_key,
        "total": total_filtered,
        "limit": limit,
        "offset": offset,
        "stats": stats,
        "items": sliced,
    }


def _compute_unified_dataset(
    db: Session,
    user: User,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    recent_cutoff = now - timedelta(days=7)

    # Index maps for deduplication across sources
    records: list[dict[str, Any]] = []
    by_phone: dict[str, dict[str, Any]] = {}
    by_email: dict[str, dict[str, Any]] = {}
    by_company: dict[str, dict[str, Any]] = {}

    def _find_or_create(
        *,
        company: str = "",
        person: str = "",
        phone: str = "",
        email: str = "",
        original_id: str = "",
        source_system: str = "",
    ) -> dict[str, Any]:
        p10 = _norm_phone_10(phone)
        em = normalize_email(email)
        ckey = _norm_name_key(company) or _norm_name_key(person)

        existing = None
        if p10 and p10 in by_phone:
            existing = by_phone[p10]
        elif em and not em.endswith("@placeholder.local") and em in by_email:
            existing = by_email[em]
        elif ckey and ckey in by_company:
            existing = by_company[ckey]

        if existing is not None:
            _add_source(existing, source_system)
            _merge_field(existing, "company_name", company)
            _merge_field(existing, "person_name", person)
            _merge_field(existing, "phone", phone)
            if not _is_placeholder_email(em):
                _merge_field(existing, "email", em)
            if p10 and p10 not in by_phone:
                by_phone[p10] = existing
            if not _is_placeholder_email(em) and em not in by_email:
                by_email[em] = existing
            if ckey and ckey not in by_company:
                by_company[ckey] = existing
            return existing

        entry = {
            "id": original_id,
            "original_id": original_id,
            "company_name": str(company or "").strip(),
            "person_name": str(person or "").strip(),
            "phone": str(phone or "").strip(),
            "whatsapp_number": str(phone or "").strip() if p10 else "",
            "email": "" if _is_placeholder_email(em) else em,
            "address": "",
            "website": "",
            "category": "",
            "region": "",
            "source_file": "",
            "source_sheet": "",
            "source_system": source_system,
            "linked_sources": [source_system],
            "created_at": "",
            "updated_at": "",
            "contact_status": "",
            "raw_call_status": "",
            "marketing_approved": False,
            "is_recent": False,
            "is_imported": False,
            "is_active_customer": False,
            "pending_review": False,
        }
        records.append(entry)
        if p10:
            by_phone[p10] = entry
        if not _is_placeholder_email(em):
            by_email[em] = entry
        if ckey:
            by_company[ckey] = entry
        return entry

    # 1. Directory Contacts (contacts table)
    dir_rows = db.query(Contact).order_by(Contact.created_at.desc()).all()
    historical_count = 0
    for c in dir_rows:
        is_hist = (c.source or "").strip().lower() in {"historical", "historical_graph"} or (
            isinstance(c.tags, list) and "historical" in c.tags
        )
        if is_hist:
            historical_count += 1
        entry = _find_or_create(
            company=c.company,
            person=c.name,
            phone=c.phone,
            email=c.email,
            original_id=f"contact:{c.id}",
            source_system="directory",
        )
        _merge_field(entry, "address", c.address)
        _merge_field(entry, "category", c.intent or c.domain)
        _merge_field(entry, "contact_status", c.intent or "directory")
        _merge_field(entry, "source_file", c.gcs_path or c.source)
        _merge_field(entry, "created_at", c.created_at.isoformat() if c.created_at else "")
        _merge_field(entry, "updated_at", c.updated_at.isoformat() if c.updated_at else "")
        if is_hist:
            _add_source(entry, "historical")
        if _is_imported_source(c.source):
            entry["is_imported"] = True
            _add_source(entry, "imported")
        if _is_recent(c.created_at, recent_cutoff):
            entry["is_recent"] = True

    # 2. Marketing Companies (marketing_companies table)
    mc_rows = db.query(MarketingCompany).order_by(MarketingCompany.id.desc()).all()
    mc_unique_keys: set[str] = set()
    for mc in mc_rows:
        if mc.company_key:
            mc_unique_keys.add(mc.company_key)
        entry = _find_or_create(
            company=mc.company,
            person=mc.contact_name,
            phone=mc.phone,
            email=mc.email,
            original_id=f"marketing:{mc.id}",
            source_system="marketing",
        )
        _merge_field(entry, "address", getattr(mc, "address", ""))
        _merge_field(entry, "region", getattr(mc, "region", ""))
        _merge_field(entry, "category", mc.category)
        _merge_field(entry, "source_file", mc.source_file)
        _merge_field(entry, "source_sheet", mc.source_sheet)
        _merge_field(entry, "raw_call_status", getattr(mc, "raw_call_status", "") or mc.call_status)
        _merge_field(entry, "contact_status", mc.call_status or mc.sales_progress or "new")
        _merge_field(entry, "created_at", mc.created_at.isoformat() if mc.created_at else "")
        _merge_field(entry, "updated_at", mc.updated_at.isoformat() if mc.updated_at else "")
        if mc.marketing_approved:
            entry["marketing_approved"] = True
        else:
            entry["pending_review"] = True
        if mc.deal_status == "won" or mc.sales_progress in {"won", "material_sent"}:
            entry["is_active_customer"] = True
        if mc.source_file:
            entry["is_imported"] = True
            _add_source(entry, "imported")
        if _is_recent(mc.created_at, recent_cutoff):
            entry["is_recent"] = True

    # 3. ERP Customers (erp_orders + erp_dispatch)
    erp_names: set[str] = set()
    for (cust,) in db.query(ErpOrder.customer).distinct().all():
        if cust and cust.strip():
            erp_names.add(cust.strip())
    for (cust,) in db.query(ErpDispatch.customer).distinct().all():
        if cust and cust.strip():
            erp_names.add(cust.strip())
    for cust in sorted(erp_names):
        entry = _find_or_create(
            company=cust,
            original_id=f"erp:{_norm_name_key(cust)}",
            source_system="erp",
        )
        entry["is_active_customer"] = True
        _merge_field(entry, "contact_status", "erp_customer")

    # 4. Tally Customers (tally_sales)
    tally_rows = db.query(TallySale.buyer, TallySale.buyer_address).distinct().all()
    tally_names: set[str] = set()
    for buyer, addr in tally_rows:
        if buyer and buyer.strip():
            tally_names.add(buyer.strip())
            entry = _find_or_create(
                company=buyer.strip(),
                original_id=f"tally:{_norm_name_key(buyer)}",
                source_system="tally",
            )
            entry["is_active_customer"] = True
            _merge_field(entry, "address", addr)
            _merge_field(entry, "contact_status", "tally_customer")

    # 5. WhatsApp Contacts (whatsapp_messages + outreach_whatsapp_messages + marketing phones)
    wa_phones: set[str] = set()
    for wm in db.query(WhatsAppMessage).all():
        p10 = _norm_phone_10(wm.phone_number)
        if p10:
            wa_phones.add(p10)
        entry = _find_or_create(
            phone=wm.phone_number,
            original_id=f"wa:{wm.id}",
            source_system="whatsapp",
        )
        _merge_field(entry, "whatsapp_number", wm.phone_number)
        _merge_field(entry, "contact_status", wm.status or "whatsapp")
    for owm in db.query(OutreachWhatsAppMessage).all():
        p10 = _norm_phone_10(owm.phone)
        if p10:
            wa_phones.add(p10)
        entry = _find_or_create(
            company=owm.company,
            person=owm.name,
            phone=owm.phone,
            original_id=f"wa_outreach:{owm.id}",
            source_system="whatsapp",
        )
        _merge_field(entry, "whatsapp_number", owm.phone)
        _merge_field(entry, "contact_status", owm.status or "whatsapp")

    # Mark records with valid WhatsApp-ready phone as reachable via whatsapp
    for r in records:
        if r.get("whatsapp_number") and "whatsapp" not in r["linked_sources"]:
            if _norm_phone_10(r["whatsapp_number"]) in wa_phones:
                _add_source(r, "whatsapp")

    # Source-wise counts (may overlap; total_unique_contacts is deduplicated)
    stats = {
        "total_unique_contacts": len(records),
        "directory_contacts": len(dir_rows),
        "marketing_companies": len(mc_unique_keys) if mc_unique_keys else len(mc_rows),
        "marketing_rows_raw": len(mc_rows),
        "erp_customers": len(erp_names),
        "tally_customers": len(tally_names),
        "whatsapp_contacts": sum(
            1 for r in records if "whatsapp" in r["linked_sources"] or bool(r["whatsapp_number"])
        ),
        "imported_contacts": sum(1 for r in records if r["is_imported"]),
        "historical_contacts": historical_count,
        "active_customers": sum(1 for r in records if r["is_active_customer"]),
        "pending_review": sum(1 for r in records if r["pending_review"]),
        "recently_added": sum(1 for r in records if r["is_recent"]),
    }
    return records, stats
