"""Safe, idempotent integration of verified historical contacts from nodes.json."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from .contact_validation import normalize_email
from .models import Contact, User


def _norm_phone_10(value: str | None) -> str:
    digits = re.sub(r"\D+", "", str(value or ""))
    if len(digits) >= 10:
        return digits[-10:]
    return digits if len(digits) >= 7 else ""


def _norm_key(value: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def _is_placeholder_email(email: str | None) -> bool:
    em = (email or "").strip().lower()
    return not em or em.endswith("@placeholder.local") or em.endswith("@historical.local")


def _load_edge_maps(edges_path: Path | None) -> tuple[dict[str, str], dict[str, str]]:
    """Extract contact_id -> domain and contact_id -> intent from edges.json."""
    domains: dict[str, str] = {}
    intents: dict[str, str] = {}
    if not edges_path or not edges_path.is_file():
        return domains, intents
    try:
        edges = json.loads(edges_path.read_text(encoding="utf-8"))
    except Exception:
        return domains, intents
    for e in edges:
        src = str(e.get("source") or "")
        tgt = str(e.get("target") or "")
        kind = str(e.get("kind") or "")
        if not src.startswith("contact:"):
            continue
        if kind == "CONTACT_IN_DOMAIN" and tgt.startswith("domain:") and src not in domains:
            domains[src] = tgt.split(":", 1)[1]
        elif kind == "CONTACT_HAS_INTENT" and tgt.startswith("intent:") and src not in intents:
            intents[src] = tgt.split(":", 1)[1]
    return domains, intents


def import_historical_nodes(
    db: Session,
    *,
    nodes_path: str | Path = "gcs_data/graph/nodes.json",
    edges_path: str | Path | None = "gcs_data/graph/edges.json",
    owner_email: str = "kalika@kalika.local",
) -> dict[str, Any]:
    """Safely integrate historical contact nodes into ``contacts`` without duplicates or overwrites."""
    n_path = Path(nodes_path)
    if not n_path.is_file():
        raise FileNotFoundError(f"Historical nodes file not found: {n_path}")

    e_path = Path(edges_path) if edges_path else None
    domain_map, intent_map = _load_edge_maps(e_path)

    raw_nodes = json.loads(n_path.read_text(encoding="utf-8"))
    contact_nodes = [n for n in raw_nodes if str(n.get("id") or "").startswith("contact:")]

    owner = db.query(User).filter(User.email == owner_email).first()
    if owner is None:
        owner = db.query(User).order_by(User.id.asc()).first()
    owner_id = owner.id if owner else 1

    existing_rows = db.query(Contact).order_by(Contact.id.asc()).all()
    existing_preserved = len(existing_rows)

    by_hist_id: dict[str, Contact] = {}
    by_phone: dict[str, Contact] = {}
    by_company: dict[str, Contact] = {}
    by_name_only: dict[str, Contact] = {}
    used_emails: set[str] = set()

    for c in existing_rows:
        if c.email:
            used_emails.add(c.email.strip().lower())
        for t in c.tags or []:
            if isinstance(t, str) and t.startswith("contact:"):
                by_hist_id[t] = c
        p10 = _norm_phone_10(c.phone)
        if p10 and p10 not in by_phone:
            by_phone[p10] = c
        ck = _norm_key(c.company)
        if ck and ck not in by_company:
            by_company[ck] = c
        nk = _norm_key(c.name)
        if not p10 and not ck and nk and nk not in by_name_only:
            by_name_only[nk] = c

    processed = 0
    newly_added = 0
    matched_merged = 0
    duplicates_skipped = 0
    skipped_empty = 0

    for node in contact_nodes:
        processed += 1
        hist_id = str(node.get("id") or "").strip()
        company = str(node.get("company") or "").strip()[:255]
        name = str(node.get("name") or "").strip()[:255]
        phone = str(node.get("phone") or "").strip()[:64]
        orig_source = str(node.get("source") or "").strip()[:512]
        domain = domain_map.get(hist_id, "")[:255]
        intent = intent_map.get(hist_id, "")[:64]

        p10 = _norm_phone_10(phone)
        ck = _norm_key(company)
        nk = _norm_key(name)

        if not p10 and not ck and not nk:
            skipped_empty += 1
            continue

        target = by_hist_id.get(hist_id)
        if target is None and p10:
            target = by_phone.get(p10)
        if target is None and ck:
            target = by_company.get(ck)
        if target is None and not p10 and not ck and nk:
            target = by_name_only.get(nk)

        if target is not None:
            # Merge ONLY blank fields; never overwrite existing non-empty/manual values.
            changed = False
            if company and not (target.company or "").strip():
                target.company = company
                changed = True
            if name and not (target.name or "").strip():
                target.name = name
                changed = True
            if phone and not (target.phone or "").strip():
                target.phone = phone
                changed = True
            if domain and not (target.domain or "").strip():
                target.domain = domain
                changed = True
            if intent and not (target.intent or "").strip():
                target.intent = intent
                changed = True
            if orig_source and not (target.gcs_path or "").strip():
                target.gcs_path = orig_source
                changed = True

            tags = list(target.tags or [])
            if hist_id not in tags:
                tags.append(hist_id)
                target.tags = tags
                changed = True
            if "historical" not in tags:
                tags.append("historical")
                target.tags = tags
                changed = True

            by_hist_id[hist_id] = target
            if p10 and p10 not in by_phone:
                by_phone[p10] = target
            if ck and ck not in by_company:
                by_company[ck] = target

            if changed:
                matched_merged += 1
            else:
                duplicates_skipped += 1
            continue

        # New historical contact
        slug = hist_id.replace(":", "-")
        placeholder_email = f"hist-{slug}@historical.local"
        while placeholder_email in used_emails:
            placeholder_email = f"hist-{slug}-{owner_id}@historical.local"
        used_emails.add(placeholder_email)

        note_parts = [f"Historical ID: {hist_id}"]
        if orig_source:
            note_parts.append(f"Source: {orig_source}")

        row = Contact(
            user_id=owner_id,
            company=company,
            name=name,
            email=placeholder_email,
            phone=phone,
            domain=domain,
            intent=intent or "general",
            tags=["historical", hist_id],
            notes=" | ".join(note_parts),
            source="historical",
            gcs_path=orig_source or "gcs_data/graph/nodes.json",
        )
        db.add(row)
        by_hist_id[hist_id] = row
        if p10:
            by_phone[p10] = row
        if ck:
            by_company[ck] = row
        if not p10 and not ck and nk:
            by_name_only[nk] = row
        newly_added += 1

    db.commit()
    return {
        "existing_contacts_preserved": existing_preserved,
        "historical_contacts_processed": processed,
        "newly_added": newly_added,
        "matched_merged": matched_merged,
        "duplicates_skipped": duplicates_skipped,
        "skipped_empty": skipped_empty,
        "total_contacts_in_db": db.query(Contact).count(),
    }
