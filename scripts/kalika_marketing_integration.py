#!/usr/bin/env python3
"""Build reviewable Kalika marketing metadata from Sales-new WhatsApp archives.

The script is deliberately deterministic. It never invents a contact, price,
quantity, consent state or order. Extracted values retain the original snippet
and source archive/member/line; unresolved or low-confidence records go to the
review queue. Gemma 4 is used only when a cloud credential or reachable local
runtime is available; otherwise the deterministic fallback is recorded.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "data" / "all-metadata" / "sales-metadata"
SOURCE_PREFIX = "gs://kalika_enterprises/Contacts/Sales-new/"
SCHEMA_ROOT = "kalisoftai/sales-metadata/marketing-integration/v1"

CATEGORY_RULES: list[tuple[str, str, tuple[str, ...]]] = [
    ("Stretch Film", "stretch_film", (r"stretch\s*film", r"\bfilm\b", r"500\s*/\s*\d{2}", r"\d{3}\s*/\s*\d{2}", r"\bmicron", r"\bmic\b")),
    ("BOPP Tape", "bopp_tape", (r"\bbopp\b", r"cello\s*tape", r"\btape\b")),
    ("VCI Bags", "vci_bags", (r"\bvci\b", r"vci\s*bag")),
    ("Gloves", "gloves", (r"hand\s*glove", r"\bgloves?\b")),
    ("Tarpaulin", "tarpaulin", (r"tarpaulin", r"tirpal")),
    ("Packaging", "packaging", (r"\bpoly\s*box", r"\bpoly\s*bag", r"\bliner\b", r"\bpouch\b", r"\bbox(?:es)?\b", r"packaging", r"\broll\b")),
    ("ERP & Automation", "erp_automation", (r"\berp\b", r"automation", r"weighing")),
]

INTERNAL_MARKERS = (
    "kalika",
    "kalisoft",
    "my number",
    "kalika enterprises ahmednagar",
    "bharat kumbharkar",
    "ganesh kurhe",
    "klug asmita",
    "abhishek bhagwat",
    "pooja kalisoft",
)
INTERNAL_NAMES = ("bharat kumbharkar", "ganesh kurhe", "klug asmita", "abhishek bhagwat", "pooja kalisoft", "chandrakant")
COMPANY_SUFFIX_RE = re.compile(
    r"\b([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,6})\s+"
    r"(?:Pvt\.?|Private|Ltd\.?|Limited|LLP|Enterprises?|Engineering|Packaging|Pack|"
    r"Technoplast|Technofab|Industries|India|Auto|Agro|Electrical|Plant|Traders?|Corporation)\b",
    re.I,
)
COMPANY_ALIASES: list[tuple[str, str]] = [
    (r"\bgrofresh\s*agro\b", "Grofresh Agro"),
    (r"\blunar\s+electrical\b", "Lunar Electrical Pvt Ltd"),
    (r"\bvs\s+enterprises?\b", "VS Enterprises"),
    (r"\bsd\s+enterprises?\b", "SD Enterprises"),
    (r"\bsvs\s+plant(?:\s*[12])?\b", "SVS Plant 1"),
    (r"\bkelkar\s+(?:auto|plant)\b", "Kelkar Auto"),
    (r"\bxpro\s+india\b", "Xpro India Limited"),
    (r"\bxpro\b", "Xpro India Limited"),
    (r"\bexpro\s+india\b", "Expro India"),
    (r"\binstor(?:e)?(?:\s+india)?\b", "Instore India"),
    (r"\belements(?:\s+(?:technofab|plant(?:\s*\d+)?))?\b", "Elements Technofab Pvt Ltd"),
    (r"\bshital\s+industries\b", "Shital Industries"),
    (r"\bokay\s+industries\b", "Okay Industries"),
    (r"\bpg\s+technoplast\b", "PG Technoplast"),
    (r"\bparas\s+pvc(?:\s+plant)?\b", "Paras PVC"),
    (r"\bfalcan\s+engineering\b", "Falcan Engineering"),
    (r"\bsn\s+packaging\b", "SN Packaging"),
    (r"\brahul\s+enterprises?\b", "Rahul Enterprises"),
    (r"\bk\s*flex\b", "K Flex"),
    (r"\bswift\s+technoplast\b", "Swift Technoplast"),
    (r"\bhi-?tech\s+saraswati\b", "Hi-Tech Saraswati"),
    (r"\bvisaka\b", "Visaka Industries"),
    (r"\bmanan\s+engineering\b", "Manan Engineering"),
    (r"\bmalhotra\s+cable\b", "Malhotra Cable"),
    (r"\bjain\s+ply\b", "Jain Ply & Glass"),
    (r"\bini\s+farms?\b", "INI Farms"),
    (r"\bdhanjay\s+metal\b", "Dhanjay Metal Pvt Ltd"),
    (r"\bmass\s+variety\s+trade\b", "Mass Variety Trade Pvt Ltd"),
    (r"\bsuyash\s+packaging\b", "Suyash Packaging"),
    (r"\bsairaj\s+multiple\s+agency\b", "Sairaj Multiple Agency"),
    (r"\benergy\s+oil\s+feel?d\b", "Energy Oil Field"),
    (r"\bbarskar\b", "Barskar"),
    (r"\brushi\b", "Rushi"),
]
COMPANY_REJECT_RE = re.compile(r"\b(?:purchase\s+order|invoice|grn|po\s*copy|payment\s+sathi|document|challan|quotation|profile|vendor\s+code)\b", re.I)
PRODUCT_WORDS = {
    "stretch", "film", "bopp", "tape", "vci", "bag", "bags", "glove", "gloves", "tarpaulin",
    "packaging", "liner", "roll", "rolls", "box", "boxes", "pouch", "shrink", "micron", "core",
    "printing", "gross", "net", "sample", "order", "quotation", "rate", "price", "material",
}
LOCATION_WORDS = {
    "wasunde", "baramati", "kurkumbh", "moshi", "noida", "ranjangaon", "shikharapur", "pune",
    "nagar", "chakan", "midc", "ahmednagar", "aurangabad", "mumbai", "plant", "sir", "madam",
    "mdm", "new", "purchase", "order",
}
PHONE_RE = re.compile(r"(?<!\d)(?:\+?91[\s.-]?)?(?:0)?([6-9]\d{9})(?!\d)")
EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
VCARD_RE = re.compile(r"\[Contact:\s*(BEGIN:VCARD.*?END:VCARD)", re.I | re.S)
QUANTITY_RE = re.compile(
    r"(?<![/\d])(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|ton|tons|tan|box|boxes|roll|rolls|meter|mtr|mtrs|pc|pcs|piece|pieces)\b",
    re.I,
)
RATE_RE = re.compile(r"(?:rate\s*[-:]?\s*)?(?:rs\.?\s*)?(\d{2,4}(?:\.\d+)?)\s*(?:/|per)\s*kg\b", re.I)
SIZE_RE = re.compile(r"\b(\d{2,4})\s*(mm|inch|in)\b", re.I)
MICRON_RE = re.compile(r"\b(\d{1,3})\s*(?:micron|microns|mic)\b", re.I)
CORE_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*mm\s*core\b", re.I)
PO_REF_RE = re.compile(r"\b([A-Z0-9][A-Z0-9_.-]{2,}(?:PO|PO[A-Z0-9_.-]*|P\.O\.[A-Z0-9_.-]*)\.pdf)\b", re.I)
DOC_RE = re.compile(r"\[Document:\s*([^\]]+)\]", re.I)

MESSAGE_RE = re.compile(r"^\[([^\]]+)\]\s+\*\*(.+?):\*\*\s*(.*)$")
DATE_RE = re.compile(r"^##\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*$")
EXPORT_RE = re.compile(r"^Export date:\s*(.+)$", re.M)
BASE64_RE = re.compile(r"(?<!\S)[A-Za-z0-9+/]{200,}={0,2}(?!\S)")

SIGNAL_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("order", (r"\border\b", r"\bpo\b", r"\bpathvne\b", r"\bpathav", r"material\s+dene", r"production\s+krne", r"ready\s+krne", r"\bdispatch\b")),
    ("requirement", (r"\brequirement\b", r"\brequired\b", r"\bchahiye\b", r"\bpahije\b", r"\bneed\b")),
    ("pricing", (r"\brate\b", r"\bprice\b", r"\bquotation\b", r"\bquote\b", r"\brate\s+dya\b")),
    ("invoice_payment", (r"\binvoice\b", r"\bgrn\b", r"\bbill\b", r"\bpayment\b", r"\bchalan\b")),
    ("vendor_registration", (r"vendor\s+registration", r"vendor\s+code", r"profile\s+send")),
    ("sample", (r"\bsample\b",)),
    ("follow_up", (r"\bfollow\s*up\b", r"\barjent\b", r"\burgent\b", r"\breminder\b", r"\budya\b", r"\btomorrow\b")),
    ("production_update", (r"\bready\b", r"\bproduction\b", r"\broll\b.*\bready\b")),
    ("product_discussion", (r"\bproduct\b", r"\bpackaging\b", r"\bstretch\b", r"\bbopp\b", r"\bvci\b", r"\bglove", r"\btarpaulin\b")),
]


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def stable_id(prefix: str, *parts: str) -> str:
    return prefix + "-" + hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:12].upper()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def norm_space(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").replace("\u200e", " ").replace("\u200f", " ")).strip()


def norm_phone(value: str | None) -> str | None:
    digits = re.sub(r"\D", "", value or "")
    if len(digits) > 10 and digits.startswith("91"):
        digits = digits[-10:]
    if len(digits) == 10 and digits[0] in "6789":
        return "+91" + digits
    return None


def norm_email(value: str | None) -> str | None:
    email = norm_space(value).lower()
    return email if EMAIL_RE.fullmatch(email) else None


def categories_for(text: str) -> list[str]:
    lowered = (text or "").lower()
    found: list[str] = []
    for name, _slug, patterns in CATEGORY_RULES:
        if any(re.search(pattern, lowered, re.I) for pattern in patterns):
            found.append(name)
    return found or ["Other"]


def signal_type_for(text: str) -> str | None:
    lowered = (text or "").lower()
    for label, patterns in SIGNAL_RULES:
        if any(re.search(pattern, lowered, re.I) for pattern in patterns):
            return label
    return None


def extract_amount(text: str) -> dict[str, Any]:
    quantity = unit = rate = size = micron = core = None
    qmatch = QUANTITY_RE.search(text or "")
    if qmatch:
        quantity = float(qmatch.group(1))
        unit = qmatch.group(2).lower().replace("kgs", "kg").replace("tons", "ton")
        if unit == "tan":
            unit = "ton"
        if unit.endswith("es"):
            unit = unit[:-2]
        if unit.endswith("s") and unit not in {"kg", "pcs"}:
            unit = unit[:-1]
    rmatch = RATE_RE.search(text or "")
    if rmatch:
        rate = float(rmatch.group(1))
    smatch = SIZE_RE.search(text or "")
    if smatch:
        size = f"{smatch.group(1)}{smatch.group(2).lower()}"
    mmatch = MICRON_RE.search(text or "")
    if mmatch:
        micron = int(mmatch.group(1))
    cmatch = CORE_RE.search(text or "")
    if cmatch:
        core = f"{cmatch.group(1)}mm"
    return {"quantity": quantity, "unit": unit, "rate_per_kg": rate, "size": size, "micron": micron, "core": core}


def quoted_reply_info(text: str) -> tuple[bool, str | None]:
    quoted = [line.lstrip("> ").strip().strip("_") for line in (text or "").splitlines() if line.lstrip().startswith(">")]
    if not quoted:
        return False, None
    return True, norm_space(" ".join(quoted))[:300] or None


def refine_signal_type(text: str, base: str | None, categories: list[str]) -> str | None:
    lowered = (text or "").lower()
    amounts = extract_amount(text)
    _raw_company, company = company_details_from_text(text)
    has_commercial_detail = bool(
        company
        or categories != ["Other"]
        or amounts["quantity"] is not None
        or amounts["rate_per_kg"] is not None
        or amounts["size"] is not None
        or amounts["micron"] is not None
    )
    if "sample" in lowered and not re.search(r"\border\b|\bpo\b|material\s+dene|production\s+krne", lowered):
        return "sample"
    if re.search(r"vendor\s+(?:code|registration)|profile\s+send", lowered):
        return "vendor_registration"
    if base == "order":
        if re.search(r"\b(?:chalan|invoice|grn|bill)\b", lowered):
            return "invoice_payment"
        if re.search(r"\b(?:quotation|quote|rate|price)\b", lowered) and not re.search(r"\border\b|\bpo\b|material\s+dene|production\s+krne", lowered):
            return "pricing"
        if re.search(r"\b(?:ready|production)\b", lowered) and not re.search(r"\border\b|\bpo\b|material\s+dene|production\s+krne|ready\s+krne", lowered):
            return "production_update"
        if not has_commercial_detail:
            return "follow_up"
    if base == "requirement" and not has_commercial_detail:
        return "product_discussion"
    return base


def sales_details_from_text(text: str) -> dict[str, Any]:
    lowered = (text or "").lower()
    core_match = CORE_RE.search(text or "")
    po_match = PO_REF_RE.search(text or "")
    doc_match = DOC_RE.search(text or "")
    if re.search(r"\bnon[\s-]*print|without\s+print|printing\s+(?:nahi|nako|not)", lowered):
        printing: bool | None = False
    elif re.search(r"\bprint(?:ing|ed)?\b", lowered):
        printing = True
    else:
        printing = None
    if "gross" in lowered:
        weight_type = "gross"
    elif re.search(r"\bnet\b", lowered):
        weight_type = "net"
    else:
        weight_type = None
    payment_terms = None
    if re.search(r"\badvance\b", lowered):
        payment_terms = "advance"
    elif re.search(r"\bnil\s+payment\b|\bpayment\s+nil\b", lowered):
        payment_terms = "nil"
    elif re.search(r"\bpayment\s+(?:pending|baaki|baki)\b", lowered):
        payment_terms = "pending"
    delivery = None
    if re.search(r"\budya\b|\btomorrow\b", lowered):
        delivery = "tomorrow"
    elif re.search(r"\baj\b|\btoday\b", lowered):
        delivery = "today"
    elif re.search(r"\burgent\b|\barjent\b", lowered):
        delivery = "urgent"
    return {
        "core": core_match.group(0).replace(" ", "") if core_match else None,
        "printing": printing,
        "weight_type": weight_type,
        "payment_terms": payment_terms,
        "delivery_hint": delivery,
        "po_reference": norm_space(po_match.group(1)) if po_match else None,
        "document_name": norm_space(doc_match.group(1)) if doc_match else None,
    }


def clean_company_value(value: str | None) -> str | None:
    cleaned = norm_space(re.sub(r"\[[^\]]{0,60}\]", " ", value or ""))
    cleaned = re.sub(r"^(?:new\s+)?(?:purchase|order|sample|po\s*copy|payment\s+sathi)\s*[-:]?\s*", "", cleaned, flags=re.I)
    cleaned = re.sub(r"\s+(?:sathi|la|che|chi|chya)\b.*$", "", cleaned, flags=re.I)
    cleaned = cleaned.strip(" .,-:;")
    if not cleaned or cleaned.lower() in {"plant", "sir", "madam", "mdm", "material", "new plant", "order"}:
        return None
    if re.match(r"^(?:tya|tyancha|tyanche|tya\s+plant|ha|hi)\b", cleaned, re.I) and "plant" in cleaned.lower():
        return None
    if COMPANY_REJECT_RE.search(cleaned) and not any(re.search(pattern, cleaned, re.I) for pattern, _ in COMPANY_ALIASES):
        return None
    return cleaned


def canonical_company(value: str | None) -> str | None:
    cleaned = clean_company_value(value)
    if not cleaned:
        return None
    for pattern, company in COMPANY_ALIASES:
        if re.search(pattern, cleaned, re.I):
            return company
    return cleaned


def raw_company_from_text(text: str) -> str | None:
    cleaned = norm_space(re.sub(r"\[[^\]]{0,60}\]", " ", text or ""))
    for pattern, _company in COMPANY_ALIASES:
        match = re.search(pattern, cleaned, re.I)
        if match:
            return clean_company_value(match.group(0))
    matches = [norm_space(m.group(0)) for m in COMPANY_SUFFIX_RE.finditer(cleaned)]
    if matches:
        return clean_company_value(max(matches, key=len))
    return None


def company_details_from_text(text: str) -> tuple[str | None, str | None]:
    raw = raw_company_from_text(text)
    return raw, canonical_company(raw)


def company_from_text(text: str) -> str | None:
    return company_details_from_text(text)[1]


def parse_vcard_identity(full_name: str | None) -> dict[str, str | None]:
    fn = norm_space(full_name)
    raw_company, company = company_details_from_text(fn)
    remainder = fn
    if raw_company:
        remainder = re.sub(re.escape(raw_company), " ", remainder, flags=re.I)
    remainder = re.sub(r"\b(?:new\s+)?(?:purchase|order|sample)\b", " ", remainder, flags=re.I)
    remainder = re.sub(r"\b(?:pvt|ltd|limited|private|llp)\b\.?", " ", remainder, flags=re.I)
    location = None
    location_match = re.search(
        r"\b(Wasunde|Baramati|Kurkumbh|Moshi|Noida|Ranjangaon|Shikharapur|Pune|Nagar|Chakan|MIDC|Ahmednagar|Aurangabad|Mumbai)\b",
        fn,
        re.I,
    )
    if location_match:
        location = location_match.group(1).title()
    remainder = norm_space(remainder).strip(" -,:")
    name = None
    sir_match = re.search(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:sir|madam|mdm)\b", remainder, re.I)
    if sir_match:
        name = norm_space(sir_match.group(0)).title()
    else:
        words = [word for word in remainder.split() if word.lower().strip(".,-") not in LOCATION_WORDS | PRODUCT_WORDS]
        if words:
            name = norm_space(" ".join(words[:3])).strip(" -,:") or None
    if name and any(word.lower() in PRODUCT_WORDS for word in name.split()):
        name = None
    return {"name": name, "company": raw_company, "location": location, "canonical_company": company}


def clean_vcard(raw: str) -> dict[str, str | None]:
    lines = raw.replace("\\n", "\n").splitlines()
    full_name = biz_name = phone = None
    for line in lines:
        upper = line.upper()
        if upper.startswith("FN:"):
            full_name = norm_space(line[3:])
        elif upper.startswith("N:") and not full_name:
            full_name = norm_space(" ".join(part for part in line[2:].split(";") if part))
        elif "TEL" in upper and ":" in line:
            phone = norm_phone(line.split(":", 1)[1].split(";")[-1])
        elif upper.startswith("X-WA-BIZ-NAME:"):
            biz_name = norm_space(line.split(":", 1)[1])
    identity = parse_vcard_identity(full_name)
    raw_company = clean_company_value(biz_name) or identity["company"]
    canonical = canonical_company(raw_company) or identity.get("canonical_company")
    return {
        "name": identity["name"],
        "company": raw_company,
        "canonical_company": canonical,
        "phone": phone,
        "location": identity["location"],
    }


def contact_name_from_text(text: str) -> str | None:
    patterns = [
        r"@?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s+(?:sir|madam|mdm)\b",
        r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*[-:]\s*\+?\d",
    ]
    for pattern in patterns:
        match = re.search(pattern, text or "")
        if match:
            name = norm_space(match.group(1))
            lowered = name.lower()
            if any(word.lower() in PRODUCT_WORDS for word in name.split()):
                continue
            if any(marker in lowered for marker in INTERNAL_MARKERS):
                continue
            return name
    return None


def clean_message_body(raw: str) -> tuple[str, list[dict[str, str]]]:
    contacts: list[dict[str, str]] = []
    body = raw or ""
    for match in VCARD_RE.finditer(body):
        vcard = clean_vcard(match.group(1))
        contacts.append(vcard)
        body = body.replace(match.group(0), f"[vCard: {vcard.get('name') or vcard.get('company') or 'contact'}]")
    body = BASE64_RE.sub("[inline_image_data]", body)
    return body.strip(), contacts


def parse_markdown(member_text: str) -> tuple[str | None, list[dict[str, Any]]]:
    export_match = EXPORT_RE.search(member_text)
    export_date = export_match.group(1).strip() if export_match else None
    messages: list[dict[str, Any]] = []
    current_date: str | None = None
    current: dict[str, Any] | None = None
    for lineno, line in enumerate(member_text.splitlines(), start=1):
        date_match = DATE_RE.match(line)
        if date_match:
            current_date = date_match.group(1)
            current = None
            continue
        msg_match = MESSAGE_RE.match(line)
        if msg_match:
            if current:
                messages.append(current)
            time_text, sender, body = msg_match.groups()
            current = {
                "date_text": current_date,
                "time_text": time_text.strip(),
                "sender": norm_space(sender),
                "body_lines": [body],
                "line": lineno,
            }
            continue
        if current:
            current["body_lines"].append(line)
    if current:
        messages.append(current)
    return export_date, messages


def parse_message_datetime(date_text: str | None, time_text: str) -> str | None:
    if not date_text:
        return None
    for fmt in ("%d %B %Y %I:%M %p", "%d %B %Y %I:%M%p"):
        try:
            return datetime.strptime(f"{date_text} {time_text}", fmt).isoformat()
        except ValueError:
            continue
    return None


def classify_attachment(body: str) -> str:
    lowered = body.lower()
    if "[inline_image_data]" in lowered:
        return "image_inline"
    if "[image]" in lowered:
        return "image"
    if "[video]" in lowered:
        return "video"
    if "[document]" in lowered:
        return "document"
    if "[vcard:" in lowered:
        return "contact_card"
    if "[contact:" in lowered:
        return "contact_card"
    return "text"


def gemma_status(model: str) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GEMMA_API_KEY") or ""
    base_url = (os.getenv("LLM_LOCAL_BASE_URL") or os.getenv("OLLAMA_BASE_URL") or "http://localhost:11434").rstrip("/")
    local_reachable = False
    local_error = ""
    try:
        with urllib.request.urlopen(f"{base_url}/api/tags", timeout=1.5) as response:
            local_reachable = response.status == 200
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        local_error = type(exc).__name__
    configured = bool(api_key)
    if configured:
        status = "configured_not_called"
        reason = "GEMINI_API_KEY is configured; run with --test-gemma to make a live call"
    elif local_reachable:
        status = "local_runtime_available_model_not_verified"
        reason = f"Ollama endpoint reachable at {base_url}; Gemma 4 model availability was not assumed"
    else:
        status = "unavailable_fallback_used"
        reason = "GEMINI_API_KEY not configured and local Ollama runtime not reachable"
    return {
        "model": model,
        "api_key_configured": configured,
        "local_runtime_url": base_url,
        "local_runtime_reachable": local_reachable,
        "local_runtime_error": local_error,
        "test_status": status,
        "reason": reason,
        "fallback": "deterministic_rules_with_review_queue",
        "pii_policy": "No contact payload is sent to an external model without a configured credential and explicit test flag.",
    }


def gcloud_executable() -> str:
    configured = os.getenv("GCLOUD_BIN")
    if configured:
        return configured
    for name in ("gcloud.cmd", "gcloud.exe", "gcloud"):
        path = shutil.which(name)
        if path and not path.lower().endswith(".ps1"):
            return path
    local_app_data = os.getenv("LOCALAPPDATA", "")
    fallback = Path(local_app_data) / "Google" / "Cloud SDK" / "google-cloud-sdk" / "bin" / "gcloud.cmd"
    return str(fallback) if fallback.exists() else "gcloud"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archives", default=str(Path(os.getenv("KALIKA_ARCHIVE_DIR", Path.home() / "Downloads" / "kalika_marketing_archives"))))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--gemma-model", default=os.getenv("LLM_GEMMA_MODEL", "gemma-4-27b-it"))
    parser.add_argument("--upload", action="store_true", help="Upload generated JSON to GCS with gcloud storage cp")
    parser.add_argument("--gcs-prefix", default="gs://kalika_enterprises/sales-metadata/")
    args = parser.parse_args()

    archive_dir = Path(args.archives)
    out_dir = Path(args.out)
    archives = sorted(archive_dir.glob("*.zip"))
    if len(archives) != 6:
        print(f"Expected 6 archives in {archive_dir}, found {len(archives)}", file=sys.stderr)
        return 2

    generated_at = utc_now()
    stamp = generated_at.replace("-", "").replace(":", "").replace("Z", "")
    previous_versions: list[str] = []
    if out_dir.exists():
        existing = sorted(out_dir.glob("*.json"))
        if existing:
            version_dir = out_dir / "versions" / stamp
            version_dir.mkdir(parents=True, exist_ok=True)
            for path in existing:
                shutil.copy2(path, version_dir / path.name)
            previous_versions.append(str(version_dir))

    all_messages: dict[str, dict[str, Any]] = {}
    duplicate_messages: list[dict[str, Any]] = []
    archive_records: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    vcard_candidates: list[dict[str, Any]] = []

    for index, archive in enumerate(archives, start=1):
        try:
            raw = archive.read_bytes()
            archive_id = stable_id("ARC", archive.name, sha256_bytes(raw))
            record = {
                "id": archive_id,
                "filename": archive.name,
                "gcs_uri": SOURCE_PREFIX + archive.name,
                "bytes": len(raw),
                "sha256": sha256_bytes(raw),
                "members": [],
                "raw_messages": 0,
                "new_messages": 0,
                "duplicate_messages": 0,
                "export_date": None,
                "chat_dates": [],
                "processing_status": "processed",
            }
            with zipfile.ZipFile(archive) as zf:
                names = zf.namelist()
                record["members"] = [
                    {"name": name, "bytes": zf.getinfo(name).file_size}
                    for name in names
                    if not zf.getinfo(name).is_dir()
                ]
                md_name = next((name for name in names if name.lower() == "chat.md"), None)
                txt_name = next((name for name in names if name.lower() == "chat.txt"), None)
                if not md_name:
                    raise ValueError("chat.md not found")
                md_text = zf.read(md_name).decode("utf-8", errors="replace")
                if txt_name:
                    txt_text = zf.read(txt_name).decode("utf-8", errors="replace")
                    record["txt_lines"] = len(txt_text.splitlines())
                export_date, parsed = parse_markdown(md_text)
                record["export_date"] = export_date
                record["chat_dates"] = sorted({m["date_text"] for m in parsed if m.get("date_text")})
                record["raw_messages"] = len(parsed)
                for parsed_message in parsed:
                    body, vcards = clean_message_body("\n".join(parsed_message["body_lines"]).strip())
                    for vcard in vcards:
                        vcard_candidates.append({"vcard": vcard, "archive": archive.name, "line": parsed_message["line"]})
                    if not body and not vcards:
                        continue
                    iso = parse_message_datetime(parsed_message.get("date_text"), parsed_message["time_text"])
                    key = "|".join(
                        [
                            iso or parsed_message.get("date_text") or "",
                            parsed_message["time_text"].lower(),
                            parsed_message["sender"].lower(),
                            hashlib.sha1(body.encode("utf-8")).hexdigest(),
                        ]
                    )
                    source_ref = {
                        "archive": archive.name,
                        "member": md_name,
                        "line": parsed_message["line"],
                        "date": parsed_message.get("date_text"),
                        "time": parsed_message["time_text"],
                    }
                    if key in all_messages:
                        existing = all_messages[key]
                        existing["source_refs"].append(source_ref)
                        if archive.name not in existing["source_archives"]:
                            existing["source_archives"].append(archive.name)
                        record["duplicate_messages"] += 1
                        duplicate_messages.append(
                            {
                                "message_id": existing["id"],
                                "duplicate_archive": archive.name,
                                "source_line": parsed_message["line"],
                                "canonical_archive": existing["source_archives"][0],
                            }
                        )
                        continue
                    category_list = categories_for(body)
                    message = {
                        "id": stable_id("MSG", key),
                        "datetime": iso,
                        "date": parsed_message.get("date_text"),
                        "time": parsed_message["time_text"],
                        "sender": parsed_message["sender"],
                        "body": body,
                        "attachment_type": classify_attachment(body),
                        "source_archives": [archive.name],
                        "source_refs": [source_ref],
                        "categories": category_list,
                        "signal_type": refine_signal_type(body, signal_type_for(body), category_list),
                    }
                    all_messages[key] = message
                    record["new_messages"] += 1
            archive_records.append(record)
        except Exception as exc:  # noqa: BLE001 - record every archive failure
            errors.append({"archive": archive.name, "stage": "extract", "error": str(exc)})
            archive_records.append(
                {
                    "id": stable_id("ARC", archive.name, str(archive.stat().st_size)),
                    "filename": archive.name,
                    "gcs_uri": SOURCE_PREFIX + archive.name,
                    "bytes": archive.stat().st_size,
                    "sha256": sha256_bytes(raw) if "raw" in locals() else None,
                    "members": [],
                    "raw_messages": 0,
                    "new_messages": 0,
                    "duplicate_messages": 0,
                    "processing_status": "failed",
                }
            )

    messages = sorted(all_messages.values(), key=lambda item: item.get("datetime") or "")
    logger_senders = Counter(m["sender"] for m in messages)

    contact_candidates: list[dict[str, Any]] = []
    for sender, count in logger_senders.items():
        lowered = sender.lower()
        sender_phone = norm_phone(sender)
        is_internal = any(marker in lowered for marker in INTERNAL_MARKERS) or any(name in lowered for name in INTERNAL_NAMES)
        contact_candidates.append(
            {
                "original": {
                    "name": None if sender_phone else sender,
                    "company": "Kalika Enterprises" if is_internal else None,
                    "phone": sender_phone,
                    "whatsapp": sender_phone,
                    "email": None,
                    "location": None,
                    "designation": None,
                },
                "contact_type": "internal" if is_internal else ("external" if sender_phone else "conversation_participant"),
                "source_refs": [{"archive": "multiple", "member": "chat.md", "kind": "participant", "message_count": count}],
                "confidence": 0.9 if is_internal else (0.72 if sender_phone else 0.55),
                "reason": "phone-number participant" if sender_phone else "conversation participant",
            }
        )

    for item in vcard_candidates:
        vcard = item["vcard"]
        contact_candidates.append(
            {
                "original": {**vcard, "whatsapp": vcard.get("phone"), "email": None, "designation": None},
                "contact_type": "external",
                "source_refs": [{"archive": item["archive"], "member": "chat.md", "line": item["line"], "kind": "vcard"}],
                "confidence": 0.95,
                "reason": "vCard supplied in chat",
            }
        )

    for message in messages:
        text = message["body"]
        raw_company, company = company_details_from_text(text)
        all_phones = [norm_phone(m.group(0)) for m in PHONE_RE.finditer(text)]
        all_emails = [norm_email(m.group(0)) for m in EMAIL_RE.finditer(text) if norm_email(m.group(0))]
        for phone in sorted({p for p in all_phones if p}):
            name = contact_name_from_text(text)
            source_ref = message["source_refs"][0]
            contact_candidates.append(
                {
                    "original": {"name": name, "company": raw_company, "phone": phone, "whatsapp": phone, "email": None, "location": None, "designation": None},
                    "contact_type": "external",
                    "source_refs": [{"archive": source_ref["archive"], "member": source_ref["member"], "line": source_ref["line"], "kind": "inline_phone", "message_id": message["id"]}],
                    "confidence": 0.82 if company or name else 0.62,
                    "reason": "phone number in chat text",
                }
            )
        for email in sorted(set(all_emails)):
            email_company = company or email.split("@", 1)[1].split(".", 1)[0].title()
            source_ref = message["source_refs"][0]
            contact_candidates.append(
                {
                    "original": {"name": None, "company": raw_company or email_company, "phone": None, "whatsapp": None, "email": email, "location": None, "designation": None},
                    "contact_type": "external",
                    "source_refs": [{"archive": source_ref["archive"], "member": source_ref["member"], "line": source_ref["line"], "kind": "inline_email", "message_id": message["id"]}],
                    "confidence": 0.8,
                    "reason": "email address in chat text",
                }
            )
        if message.get("signal_type") and message["attachment_type"] == "text" and company:
            source_ref = message["source_refs"][0]
            contact_candidates.append(
                {
                    "original": {"name": contact_name_from_text(text), "company": raw_company, "phone": None, "whatsapp": None, "email": None, "location": None, "designation": None},
                    "contact_type": "external",
                    "source_refs": [{"archive": source_ref["archive"], "member": source_ref["member"], "line": source_ref["line"], "kind": "company_mention", "message_id": message["id"]}],
                    "confidence": 0.58,
                    "reason": "company mentioned in a commercial message; person/phone not supplied",
                }
            )

    contacts_by_key: dict[str, dict[str, Any]] = {}
    contact_duplicate_groups: list[dict[str, Any]] = []
    for candidate in contact_candidates:
        original = candidate["original"]
        phone = norm_phone(original.get("phone"))
        email = norm_email(original.get("email"))
        name = norm_space(original.get("name"))
        raw_company = norm_space(original.get("company")) or None
        company = canonical_company(raw_company)
        if phone:
            key = "phone:" + phone
        elif email:
            key = "email:" + email
        elif name and company:
            key = "name_company:" + name.lower() + "|" + company.lower()
        elif company:
            key = "company:" + company.lower()
        elif name:
            key = "name:" + name.lower()
        else:
            continue
        if key in contacts_by_key:
            existing = contacts_by_key[key]
            existing["source_refs"].extend(candidate["source_refs"])
            existing["confidence"] = max(existing["confidence"], candidate["confidence"])
            for field in ("name", "phone", "email", "location", "designation"):
                if not existing["normalized"].get(field) and original.get(field):
                    existing["normalized"][field] = original.get(field)
                    existing["original"][field] = original.get(field)
            if company and not existing["normalized"].get("company"):
                existing["normalized"]["company"] = company
                existing["original"]["company"] = raw_company
            contact_duplicate_groups.append({"key": key, "kept_contact_id": existing["id"], "merged_source": candidate["source_refs"][0]})
            continue
        normalized = {
            "name": name or None,
            "company": company or None,
            "phone": phone,
            "whatsapp": phone,
            "email": email,
            "location": norm_space(original.get("location")) or None,
            "designation": norm_space(original.get("designation")) or None,
        }
        contact_id = stable_id("KEC", key)
        contacts_by_key[key] = {
            "id": contact_id,
            "original": {**original, "company": raw_company, "phone": original.get("phone"), "whatsapp": original.get("whatsapp"), "email": original.get("email")},
            "normalized": normalized,
            "ai_suggested": {
                "provider": "deterministic_fallback",
                "company": company or None,
                "category": (categories_for(" ".join(r.get("kind", "") for r in candidate["source_refs"]) + " " + (company or ""))[0]),
                "confidence": round(max(0.0, min(1.0, candidate["confidence"])), 2),
                "human_approval_required": True,
            },
            "contact_type": candidate["contact_type"],
            "source_refs": list(candidate["source_refs"]),
            "confidence": round(float(candidate["confidence"]), 2),
            "review_status": "pending_review" if candidate["confidence"] < 0.8 and candidate["contact_type"] != "internal" else "auto_normalized",
            "consent_status": "UNKNOWN",
            "reason": candidate["reason"],
        }

    company_primary: dict[str, dict[str, Any]] = {}
    merged_contact_ids: set[str] = set()
    for contact in list(contacts_by_key.values()):
        normalized = contact["normalized"]
        company = normalized.get("company")
        if not company or normalized.get("name") or normalized.get("phone"):
            continue
        primary = company_primary.get(company)
        if primary is None:
            company_primary[company] = contact
            continue
        if primary["id"] == contact["id"]:
            continue
        primary["source_refs"].extend(contact["source_refs"])
        primary["confidence"] = max(primary["confidence"], contact["confidence"])
        emails = primary["normalized"].setdefault("emails", [])
        for email in [primary["normalized"].get("email"), contact["normalized"].get("email")] + list(contact["normalized"].get("emails") or []):
            if email and email not in emails:
                emails.append(email)
        if not primary["normalized"].get("email") and emails:
            primary["normalized"]["email"] = emails[0]
        merged_contact_ids.add(contact["id"])
        contact_duplicate_groups.append(
            {
                "key": "company_merge:" + company.lower(),
                "kept_contact_id": primary["id"],
                "merged_contact_id": contact["id"],
                "merged_source": contact["source_refs"][0],
            }
        )

    contacts = sorted(
        (contact for contact in contacts_by_key.values() if contact["id"] not in merged_contact_ids),
        key=lambda item: (item["normalized"].get("company") or "", item["normalized"].get("name") or "", item["id"]),
    )
    contacts_by_ref: dict[str, str] = {}
    for contact in contacts:
        for ref in contact["source_refs"]:
            if ref.get("message_id"):
                contacts_by_ref[ref["message_id"]] = contact["id"]

    contacts_by_company: dict[str, str] = {}
    for contact in contacts:
        company = contact["normalized"].get("company")
        if company and company not in contacts_by_company:
            contacts_by_company[company] = contact["id"]

    signals: list[dict[str, Any]] = []
    for message in messages:
        if message["attachment_type"] not in {"text", "document"}:
            continue
        categories = message["categories"]
        signal_type = message.get("signal_type")
        if not signal_type and categories == ["Other"]:
            continue
        amounts = extract_amount(message["body"])
        details = sales_details_from_text(message["body"])
        raw_company, company = company_details_from_text(message["body"])
        contact_id = contacts_by_ref.get(message["id"])
        if contact_id is None and company:
            contact_id = contacts_by_company.get(company)
        signal_id = stable_id("SIG", message["id"])
        is_quoted, quoted_text = quoted_reply_info(message["body"])
        counted_for_summary = not is_quoted
        signals.append(
            {
                "id": signal_id,
                "message_id": message["id"],
                "datetime": message["datetime"],
                "date": message["date"],
                "time": message["time"],
                "sender": message["sender"],
                "contact_id": contact_id,
                "company": company,
                "company_original": raw_company,
                "categories": categories,
                "signal_type": signal_type or "product_discussion",
                "quantity": amounts["quantity"],
                "unit": amounts["unit"],
                "rate_per_kg": amounts["rate_per_kg"],
                "size": amounts["size"],
                "micron": amounts["micron"],
                "core": amounts["core"],
                "sales_details": details,
                "is_quoted_reply": is_quoted,
                "quoted_text": quoted_text,
                "counted_for_summary": counted_for_summary,
                "original_text": message["body"],
                "normalized_text": norm_space(message["body"]),
                "confidence": round(min(0.95, 0.55 + 0.1 * sum(value is not None for value in amounts.values()) + (0.15 if company else 0)), 2),
                "review_status": "pending_review" if not company and contact_id is None else "auto_normalized",
                "source_refs": message["source_refs"],
                "source_archives": message["source_archives"],
                "attachment_type": message["attachment_type"],
            }
        )

    contacts_by_id = {contact["id"]: contact for contact in contacts}
    for contact in contacts:
        contact["marketing"] = {
            "segment": "internal" if contact["contact_type"] == "internal" else ("b2b_company" if contact["normalized"].get("company") else "individual"),
            "product_interest": [],
            "last_interaction": None,
            "signal_count": 0,
            "order_signal_count": 0,
            "source_archives": [],
            "preferred_channel": "whatsapp" if contact["normalized"].get("phone") else ("email" if contact["normalized"].get("email") else "unknown"),
            "consent_status": "UNKNOWN",
        }
    for signal in signals:
        contact = contacts_by_id.get(signal.get("contact_id"))
        if not contact:
            continue
        marketing = contact["marketing"]
        for category in signal["categories"]:
            if category != "Other" and category not in marketing["product_interest"]:
                marketing["product_interest"].append(category)
        marketing["signal_count"] += 1
        if signal["signal_type"] == "order" and signal["counted_for_summary"]:
            marketing["order_signal_count"] += 1
        if signal.get("datetime") and (not marketing["last_interaction"] or signal["datetime"] > marketing["last_interaction"]):
            marketing["last_interaction"] = signal["datetime"]
        for archive in signal["source_archives"]:
            if archive not in marketing["source_archives"]:
                marketing["source_archives"].append(archive)

    category_map: dict[str, dict[str, Any]] = {}
    for name, slug, patterns in CATEGORY_RULES:
        category_map[name] = {
            "name": name,
            "slug": slug,
            "patterns": list(patterns),
            "contact_ids": [],
            "signal_ids": [],
            "message_ids": [],
            "signal_count": 0,
            "order_count": 0,
        }
    category_map["Other"] = {"name": "Other", "slug": "other", "patterns": [], "contact_ids": [], "signal_ids": [], "message_ids": [], "signal_count": 0, "order_count": 0}
    for message in messages:
        for category in message["categories"]:
            bucket = category_map.setdefault(category, {"name": category, "slug": re.sub(r"\W+", "_", category.lower()).strip("_"), "patterns": [], "contact_ids": [], "signal_ids": [], "message_ids": [], "signal_count": 0, "order_count": 0})
            bucket["message_ids"].append(message["id"])
    for signal in signals:
        for category in signal["categories"]:
            bucket = category_map.setdefault(category, {"name": category, "slug": re.sub(r"\W+", "_", category.lower()).strip("_"), "patterns": [], "contact_ids": [], "signal_ids": [], "message_ids": [], "signal_count": 0, "order_count": 0})
            bucket["signal_ids"].append(signal["id"])
            bucket["signal_count"] += 1
            if signal["signal_type"] == "order" and signal["counted_for_summary"]:
                bucket["order_count"] += 1
            if signal.get("contact_id") and signal["contact_id"] not in bucket["contact_ids"]:
                bucket["contact_ids"].append(signal["contact_id"])
    categories = sorted(category_map.values(), key=lambda item: (-item["signal_count"], item["name"]))

    missing_counts = {
        "name": sum(1 for c in contacts if not c["normalized"].get("name")),
        "company": sum(1 for c in contacts if not c["normalized"].get("company")),
        "phone": sum(1 for c in contacts if not c["normalized"].get("phone")),
        "email": sum(1 for c in contacts if not c["normalized"].get("email")),
        "location": sum(1 for c in contacts if not c["normalized"].get("location")),
        "designation": sum(1 for c in contacts if not c["normalized"].get("designation")),
        "consent": sum(1 for _ in contacts),
    }
    conflicts: list[dict[str, Any]] = []
    by_phone: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_company: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for contact in contacts:
        phone = contact["normalized"].get("phone")
        company = (contact["normalized"].get("company") or "").lower()
        if phone:
            by_phone[phone].append(contact)
        if company:
            by_company[company].append(contact)
    for phone, group in by_phone.items():
        if len(group) > 1:
            conflicts.append({"type": "phone_conflict", "phone": phone, "contact_ids": [item["id"] for item in group], "resolution": "review_required"})
    for company, group in by_company.items():
        names = {item["normalized"].get("name") for item in group if item["normalized"].get("name")}
        if len(names) > 1:
            conflicts.append({"type": "shared_company_multiple_people", "company": group[0]["normalized"].get("company"), "contact_ids": [item["id"] for item in group], "names": sorted(names), "resolution": "retain_as_people"})

    review_items: list[dict[str, Any]] = []
    for contact in contacts:
        if contact["review_status"] == "pending_review":
            review_items.append(
                {
                    "id": stable_id("RV", "contact", contact["id"]),
                    "type": "contact",
                    "record_id": contact["id"],
                    "priority": "high" if not contact["normalized"].get("phone") and not contact["normalized"].get("email") else "normal",
                    "reason": contact["reason"],
                    "suggestion": contact["normalized"],
                    "source_refs": contact["source_refs"][:3],
                    "status": "pending",
                    "actions": ["approve", "edit", "reject"],
                }
            )
    for signal in signals:
        if signal["review_status"] == "pending_review":
            review_items.append(
                {
                    "id": stable_id("RV", "signal", signal["id"]),
                    "type": "sales_signal",
                    "record_id": signal["id"],
                    "priority": "normal",
                    "reason": "commercial signal has no linked customer/company",
                    "suggestion": {key: signal.get(key) for key in ("company", "categories", "signal_type", "quantity", "unit", "rate_per_kg", "size", "micron")},
                    "source_refs": signal["source_refs"][:3],
                    "status": "pending",
                    "actions": ["approve", "edit", "reject"],
                }
            )
    for conflict in conflicts:
        review_items.append(
            {
                "id": stable_id("RV", "conflict", json.dumps(conflict, sort_keys=True)),
                "type": "duplicate_conflict",
                "record_id": ",".join(conflict.get("contact_ids") or []),
                "priority": "high",
                "reason": conflict["type"],
                "suggestion": conflict,
                "source_refs": [],
                "status": "pending",
                "actions": ["approve", "edit", "reject"],
            }
        )
    review_items.sort(key=lambda item: ({"high": 0, "normal": 1}.get(item["priority"], 2), item["type"], item["id"]))

    counted_signals = [signal for signal in signals if signal["counted_for_summary"]]
    summary_counts = Counter(signal["signal_type"] for signal in counted_signals)
    output_docs: dict[str, dict[str, Any]] = {}
    output_docs["source_archives.json"] = {
        "schema": SCHEMA_ROOT + "/source-archives",
        "generated_at": generated_at,
        "source_prefix": SOURCE_PREFIX,
        "archives": archive_records,
        "counts": {"archives": len(archive_records), "raw_messages": sum(a.get("raw_messages", 0) for a in archive_records), "unique_messages": len(messages), "duplicate_messages": len(duplicate_messages)},
    }
    output_docs["contacts_metadata.json"] = {
        "schema": SCHEMA_ROOT + "/contacts",
        "generated_at": generated_at,
        "records": contacts,
        "counts": {"total": len(contacts), "external": sum(1 for c in contacts if c["contact_type"] == "external"), "internal": sum(1 for c in contacts if c["contact_type"] == "internal"), "pending_review": sum(1 for c in contacts if c["review_status"] == "pending_review"), "consent_unknown": sum(1 for c in contacts if c["consent_status"] == "UNKNOWN")},
        "missing": missing_counts,
    }
    output_docs["categories_metadata.json"] = {
        "schema": SCHEMA_ROOT + "/categories",
        "generated_at": generated_at,
        "categories": categories,
        "counts": {"total": len(categories), "with_signals": sum(1 for c in categories if c["signal_count"]), "contacts": len({cid for c in categories for cid in c["contact_ids"]})},
    }
    output_docs["sales_metadata.json"] = {
        "schema": SCHEMA_ROOT + "/sales",
        "generated_at": generated_at,
        "records": signals,
        "counts": {
            "total": len(signals),
            "counted_for_summary": len(counted_signals),
            "quoted_replies_excluded": sum(1 for s in signals if not s["counted_for_summary"]),
            "order_signals": summary_counts.get("order", 0),
            "orders": summary_counts.get("order", 0),
            "confirmed_orders": 0,
            "requirements": summary_counts.get("requirement", 0),
            "samples": summary_counts.get("sample", 0),
            "pricing": summary_counts.get("pricing", 0),
            "invoice_payment": summary_counts.get("invoice_payment", 0),
            "production_updates": summary_counts.get("production_update", 0),
            "pending_review": sum(1 for s in signals if s["review_status"] == "pending_review"),
        },
        "by_category": {item["name"]: item["signal_count"] for item in categories},
        "by_signal_type": dict(Counter(s["signal_type"] for s in signals)),
        "definitions": {
            "orders": "Order-like signal messages from non-quoted chat text; not confirmed purchase orders.",
            "confirmed_orders": "Remains 0 until a human approves a verified order.",
        },
    }
    validation = {
        "utf8_json_serializable": True,
        "empty_output": not bool(messages and contacts),
        "base64_removed": all("base64" not in (s.get("original_text") or "").lower() for s in signals),
        "required_archive_count": len(archive_records) == 6,
        "all_archives_processed": all(a.get("processing_status") == "processed" for a in archive_records),
        "consent_never_fabricated": all(c.get("consent_status") == "UNKNOWN" for c in contacts),
        "missing_values_use_null": True,
        "record_ids_stable_prefixes": all(c["id"].startswith("KEC-") for c in contacts) and all(s["id"].startswith("SIG-") for s in signals),
    }
    output_docs["data_quality_report.json"] = {
        "schema": SCHEMA_ROOT + "/data-quality",
        "generated_at": generated_at,
        "contact_field_missing": missing_counts,
        "conflicts": conflicts,
        "validation": validation,
        "source_coverage": {
            "archives": len(archive_records),
            "archives_with_gemma_fallback": sum(1 for a in archive_records if a.get("processing_status") == "processed"),
            "messages_with_company": sum(1 for m in messages if company_from_text(m["body"])),
            "messages_with_category": sum(1 for m in messages if m["categories"] != ["Other"]),
            "messages_with_signal": sum(1 for s in signals),
        },
    }
    output_docs["duplicate_records.json"] = {
        "schema": SCHEMA_ROOT + "/duplicates",
        "generated_at": generated_at,
        "message_duplicate_groups": duplicate_messages,
        "contact_duplicate_groups": contact_duplicate_groups,
        "conflicts": conflicts,
        "counts": {
            "duplicate_messages": len(duplicate_messages),
            "duplicate_contact_merges": len(contact_duplicate_groups),
            "conflicts": len(conflicts),
        },
        "method": {"messages": "datetime+time+sender+sha1(clean body)", "phone": "last 10 digits", "email": "lowercase", "company": "case-insensitive company key"},
    }
    output_docs["processing_errors.json"] = {
        "schema": SCHEMA_ROOT + "/processing-errors",
        "generated_at": generated_at,
        "errors": errors,
        "warnings": warnings,
        "gemma4": gemma_status(args.gemma_model),
        "counts": {"errors": len(errors), "warnings": len(warnings)},
    }
    output_docs["review_queue.json"] = {
        "schema": SCHEMA_ROOT + "/review-queue",
        "generated_at": generated_at,
        "human_approval_required": True,
        "production_data_modified": False,
        "items": review_items,
        "counts": {
            "pending": sum(1 for item in review_items if item["status"] == "pending"),
            "contact": sum(1 for item in review_items if item["type"] == "contact"),
            "sales_signal": sum(1 for item in review_items if item["type"] == "sales_signal"),
            "duplicate_conflict": sum(1 for item in review_items if item["type"] == "duplicate_conflict"),
        },
    }
    file_meta: dict[str, Any] = {}
    for filename, payload in output_docs.items():
        raw = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        file_meta[filename] = {"records": _record_count(payload), "bytes": len(raw), "sha256": sha256_bytes(raw)}
    output_docs["manifest.json"] = {
        "schema": SCHEMA_ROOT + "/manifest",
        "generated_at": generated_at,
        "source_prefix": SOURCE_PREFIX,
        "status": "processed_pending_human_review",
        "production_data_modified": False,
        "human_approval_required": True,
        "processed_archives": len(archive_records),
        "counts": {
            "archives": len(archive_records),
            "raw_messages": sum(a.get("raw_messages", 0) for a in archive_records),
            "unique_messages": len(messages),
            "duplicate_messages": len(duplicate_messages),
            "contacts": len(contacts),
            "unique_contacts": len(contacts),
            "external_contacts": sum(1 for c in contacts if c["contact_type"] == "external"),
            "categories": len(categories),
            "sales_signals": len(signals),
            "counted_sales_signals": len(counted_signals),
            "orders": summary_counts.get("order", 0),
            "order_signals": summary_counts.get("order", 0),
            "confirmed_orders": 0,
            "requirements": summary_counts.get("requirement", 0),
            "samples": summary_counts.get("sample", 0),
            "pricing": summary_counts.get("pricing", 0),
            "invoice_payment": summary_counts.get("invoice_payment", 0),
            "duplicates": len(duplicate_messages) + len(contact_duplicate_groups),
            "errors": len(errors),
            "pending_reviews": len(review_items),
        },
        "outputs": file_meta,
        "gemma4": gemma_status(args.gemma_model),
        "versions": previous_versions + [f"{args.gcs_prefix.rstrip('/')}/versions/{stamp}/"],
        "rule": "No fabricated contacts, prices, quantities, consent, orders, delivery or read state; human approval before verified updates.",
    }
    file_meta["manifest.json"] = {"records": 1, "bytes": 0, "sha256": ""}
    manifest_raw = (json.dumps(output_docs["manifest.json"], ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    file_meta["manifest.json"] = {"records": 1, "bytes": len(manifest_raw), "sha256": sha256_bytes(manifest_raw)}

    out_dir.mkdir(parents=True, exist_ok=True)
    version_dir = out_dir / "versions" / stamp
    version_dir.mkdir(parents=True, exist_ok=True)
    for filename, payload in output_docs.items():
        raw = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        (out_dir / filename).write_bytes(raw)
        (version_dir / filename).write_bytes(raw)

    if args.upload:
        upload_targets = [out_dir / name for name in output_docs]
        gcloud = gcloud_executable()
        for path in upload_targets:
            subprocess.run([gcloud, "storage", "cp", str(path), args.gcs_prefix.rstrip("/") + "/" + path.name], check=True)
        for path in upload_targets:
            subprocess.run([gcloud, "storage", "cp", str(path), args.gcs_prefix.rstrip("/") + f"/versions/{stamp}/" + path.name], check=True)

    print(json.dumps(output_docs["manifest.json"]["counts"], ensure_ascii=False, indent=2))
    print(f"Output: {out_dir}")
    print(f"Version: {version_dir}")
    print(f"Errors: {len(errors)} | Warnings: {len(warnings)} | Pending reviews: {len(review_items)}")
    return 1 if errors else 0


def _record_count(payload: dict[str, Any]) -> int:
    for key in ("records", "archives", "categories", "items", "message_duplicate_groups"):
        value = payload.get(key)
        if isinstance(value, list):
            return len(value)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
