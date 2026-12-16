# Kalika Customer Engagement Desk — Next Roadmap (Deployment-Ready)

**Document type:** Roadmap + implementation reference
**Business:** Kalika Enterprises x KalisoftAI
**Status:** Phase 0 documentation deployment DONE (2026-12-02); implementation phases 1-6 NEXT
**Branch:** `feature/customer-engagement-desk-roadmap` (from `sales-update`)
**Repository:** `KalisoftAI/ai_pitch_agent`

**Inputs folded into this roadmap**

| Input | Location | Role |
|---|---|---|
| Customer Engagement Desk spec package | `gs://sales-crm/prompts/Kalika_Customer_Engagement_Desk_Specification (1).zip` (8,764 bytes; `README.md` 935 bytes + `customer_engagement_desk_spec.md` 23,440 bytes) | Requirements source |
| Sales-new actual data | `gs://kalika_enterprises/Contacts/Sales-new/Sales - Marketing-27-11.zip` (11,587 bytes) | Real observed chat export |
| Marketing contact workbooks | `gs://kalika_enterprises/sales-contacts/` (4 workbooks) | Real observed contact pool |
| Current roadmap markdown | `gcs_data/sales-metadata__Kalika_Real_Time_Customer_Feedback_System.md` (read directly, first) | Existing roadmap baseline |
| Refinements | `OUTREACH_MODULE_GUIDE.md`, `OUTREACH_MASTER.md`, `docs/IMPLEMENTATION_ROADMAP.md`, `ROADMAP.md`, `Hardware_USB_GCS_Data_Stats_And_Patterns.md`, `SALES_LEAD_METADATA.md` | Details from other branches |

---

## 1. Purpose and scope

Extend the existing Kalika ERP Sales/Outreach workspace with a unified **Customer Engagement Desk** that connects:

1. Existing customer/contact records.
2. Company Intelligence profiles.
3. A Sales Storyboard built on the **existing** sales pipeline.
4. The existing Outreach template registry.
5. An Instagram link library and product media/catalogue library.
6. A compliant WhatsApp Campaign Builder.
7. Delivery, reply, engagement and conversion analytics.

**Non-negotiable constraint:** Kalika ERP stays the source of truth. Extend the existing Outreach module; do not create a duplicate contacts database, a second pipeline, or a parallel send path. No MVP stage may fabricate opt-in, delivery, or read state.

```text
Existing Contacts
      |
      v
Company Intelligence ---- Sales Storyboard
      |                         |
      +-----------+-------------+
                  |
            Contact Selection (consent + eligibility)
                  |
            Outreach Templates (existing + new)
                  |
         Instagram / Website links + media
                  |
            Preview & Manual Approval
                  |
       WhatsApp Business Platform (official)
                  |
       Delivery / Replies / Engagement
                  |
            Sales Follow-up / Opportunity
                  |
               Kalika ERP
```

---

## 2. Source intake and verification

### 2.1 Spec package

The specification zip was read in full. It contains `README.md` and `customer_engagement_desk_spec.md` (15 sections: objective, constraints, navigation, template studio, campaign builder, data contracts, API contracts, analytics, security, repository audit, testing, phases, acceptance, business impact, official references).

The spec explicitly states it is a **proposed specification, not a code audit**; the repository must be inspected before coding. The 49-record batch is an internal queue chunk only, never a WhatsApp sending allowance.

### 2.2 Corrected copy commands used

The supplied command listed four sources with no destination. The corrected form used for intake was:

```powershell
# Spec + Sales-new
gcloud storage cp "gs://sales-crm/prompts/Kalika_Customer_Engagement_Desk_Specification (1).zip" .
gcloud storage cp "gs://kalika_enterprises/Contacts/Sales-new/Sales - Marketing-27-11.zip" .

# Marketing workbooks (each to an explicit destination directory)
gcloud storage cp "gs://kalika_enterprises/sales-contacts/RECENT_marketing_list_kalika.xlsx" .
gcloud storage cp "gs://kalika_enterprises/sales-contacts/marketing_list_kalika (1).xlsx" .
gcloud storage cp "gs://kalika_enterprises/sales-contacts/marketing_list_kalika (2).xlsx" .
gcloud storage cp "gs://kalika_enterprises/sales-contacts/sales-contacts__marketing_list_kalika_(1).xlsx" .
```

### 2.3 Reconciliation finding (important)

`kalika_enterprises/Contacts/Sales-new` currently contains **one zip that is a WhatsApp chat export**, not a structured contact table. The structured contact pool is actually under `kalika_enterprises/sales-contacts/`. The roadmap therefore uses:

- **Sales-new** for observed sales intent, order language, and reply patterns.
- **sales-contacts workbooks** for the contactable pool (phones, emails, companies).
- **existing app tables** for the live customer/company source of truth.

---

## 3. Exact data inventory (observed 2026-12-02)

### 3.1 GCS objects read

| Object | Bytes | Notes |
|---|---:|---|
| `sales-crm/prompts/Kalika_Customer_Engagement_Desk_Specification (1).zip` | 8,764 | Spec package |
| `kalika_enterprises/Contacts/Sales-new/Sales - Marketing-27-11.zip` | 11,587 | Contains `chat.md` (5,589 B) + `chat.txt` (5,794 B) |
| `kalika_enterprises/sales-contacts/RECENT_marketing_list_kalika.xlsx` | 250,873 | 6 sheets |
| `kalika_enterprises/sales-contacts/marketing_list_kalika (1).xlsx` | 195,781 | 4 sheets |
| `kalika_enterprises/sales-contacts/marketing_list_kalika (2).xlsx` | 309,741 | 9 sheets |
| `kalika_enterprises/sales-contacts/sales-contacts__marketing_list_kalika_(1).xlsx` | 195,781 | 4 sheets; same size as `(1)` |

### 3.2 Sales-new chat export (27-Nov-2026)

| Metric | Exact value |
|---|---:|
| Source lines (`chat.md`) | 149 |
| Parsed messages | 61 |
| Participants | 7 |
| Forwarded messages | 9 |
| Image attachments | 9 |
| Document attachments | 3 |
| Video attachments | 1 |
| Deleted messages | 2 |
| `@` mentions | 4 |
| First message | 9:06 am |
| Last message | 4:21 pm |

Participant message counts: Chandrakant Gadekar Kalika 42, Ganesh Kurhe Kalika 11, Klug Asmita Pawar 3, Pooja Kalisoft 2, Bharat Kumbharkar 1, My Number 1, You 1.

Observed sales signals in the export: stretch film 500/23 (300 kg), 130mm/50 mic (500 kg), 500/51 (1 ton), rates 147/154/165 per kg, VCI/liner boxes, Malhotra cable sizes 1.5"/3"/18", Kelkar Auto bag 60x49x44 (10 nos), invoice/GRN corrections, and vendor-code document requests. These are intent samples only; they are not a contact list.

### 3.3 Marketing workbooks (per sheet, exact)

| Workbook | Sheet | Rows | Phones (non-null / unique) | Emails (non-null / unique) | Names/companies unique |
|---|---|---:|---:|---:|---:|
| RECENT_marketing_list_kalika.xlsx | new_list | 265 | 108 / 107 | 62 / 62 | 263 names |
| RECENT_marketing_list_kalika.xlsx | Sheet9 | 32 | 32 / 32 | - | 32 companies |
| RECENT_marketing_list_kalika.xlsx | main list | 152 | 110 / 107 | 56 / 55 | 152 companies |
| RECENT_marketing_list_kalika.xlsx | removed duplicates - mail list | 516 | 282 / 280 | 230 / 228 | 514 names |
| RECENT_marketing_list_kalika.xlsx | Sheet1 | 1,126 | 106 / 106 | 96 / 95 | 511 names |
| RECENT_marketing_list_kalika.xlsx | Sheet3 | 10 | - | - | call log |
| marketing_list_kalika (1).xlsx | removed duplicates - mail list | 514 | 266 / 264 | 228 / 226 | 513 names |
| marketing_list_kalika (1).xlsx | main list | 152 | 110 / 107 | 56 / 55 | 152 companies |
| marketing_list_kalika (1).xlsx | Sheet1 | 1,126 | 106 / 106 | 96 / 95 | 511 names |
| marketing_list_kalika (1).xlsx | Sheet3 | 10 | - | - | call log |
| marketing_list_kalika (2).xlsx | international contacts | 8 | 0 / 0 | 0 / 0 | 8 companies |
| marketing_list_kalika (2).xlsx | Purchase_manager_list | 336 | 300 / 245 | - | 233 companies |
| marketing_list_kalika (2).xlsx | south-region | 47 | - | - | 46 companies |
| marketing_list_kalika (2).xlsx | new_list | 264 | 196 / 195 | 76 / 76 | 262 names |
| marketing_list_kalika (2).xlsx | removed duplicates - mail list | 516 | 282 / 280 | 230 / 228 | 512 names |
| marketing_list_kalika (2).xlsx | Sheet9 | 32 | 32 / 32 | - | 32 companies |
| marketing_list_kalika (2).xlsx | main list | 152 | 110 / 107 | 56 / 55 | 152 companies |
| marketing_list_kalika (2).xlsx | Sheet1 | 1,126 | 106 / 106 | 96 / 95 | 511 names |
| marketing_list_kalika (2).xlsx | Sheet3 | 10 | - | - | call log |
| sales-contacts__marketing_list_kalika_(1).xlsx | removed duplicates - mail list | 514 | 266 / 264 | 228 / 226 | 513 names |
| sales-contacts__marketing_list_kalika_(1).xlsx | main list | 152 | 110 / 107 | 56 / 55 | 152 companies |
| sales-contacts__marketing_list_kalika_(1).xlsx | Sheet1 | 1,126 | 106 / 106 | 96 / 95 | 511 names |
| sales-contacts__marketing_list_kalika_(1).xlsx | Sheet3 | 10 | - | - | call log |

### 3.4 Deduplicated union across all four workbooks

| Measure | Exact value |
|---|---:|
| Unique phone numbers (last-10 digit normalization) | **787** |
| Unique email addresses (lowercased) | **351** |
| Unique company strings (case-insensitive) | **471** |
| Unique contact-name strings (case-insensitive) | **774** |
| Workbooks / sheet instances | 4 / 23 |

**Interpretation:** 787 unique phone numbers is the realistic WhatsApp-eligible candidate pool before consent filtering. 351 emails is the email-ready subset. Consent must be captured explicitly; the workbooks contain no consent column, so none of these are opted-in by default.

### 3.5 Existing application snapshot (local dev DB, 2026-11-08, reference only)

| Table | Rows |
|---|---:|
| contacts | 8,796 |
| marketing_companies | 1,033 |
| tally_sales | 5,902 |
| campaign_messages | 32 |
| campaigns | 14 |
| message_templates | 26 |
| whatsapp_messages | 27 |
| company_visits | 3 |
| erp_orders | 89 |
| erp_dispatch | 117 |
| users | 7 |
| audit_logs | 158 |
| sync_runs | 12 |

Marketing companies: 481/1,033 with email, 536/1,033 with phone, 489/1,033 with category. This is a **local snapshot**, not production; production numbers must be read from the live API with a signed-in account.

### 3.6 GCS bucket context (observed 2026-11-23)

| Bucket | Objects | Bytes |
|---|---:|---:|
| kalisoftai-datahub | 976 | 1,347,152,134 |
| kalika_enterprises | 358 | 698,997,262 |
| sales-crm | 139 | 1,616,994,595 |
| Total | 1,473 | 3,663,143,991 |

`kalika_enterprises/sales-metadata` held 25 objects / 7,391,300 bytes before this deployment; this roadmap adds 2 metadata objects (markdown + JSON).

---

## 4. Architecture

```text
+---------------------------- SOURCES (read-only) ----------------------------+
| Contacts/Sales-new (1 chat zip)  | sales-contacts (4 xlsx, 23 sheets)         |
| existing ERP contacts (8,796)    | existing companies (1,033)                 |
+------------------------------------+-----------------------------------------+
                                     v
+----------------------------- IDENTITY RESOLVER -----------------------------+
| normalize phone (last-10) -> dedupe 787 | normalize email -> dedupe 351      |
| company match -> 471 strings | link to existing contact_id / company_id      |
| consent lookup (no consent column -> UNKNOWN, never OPTED_IN)                |
+------------------------------------+-----------------------------------------+
                                     v
+--------------------------- ENGAGEMENT DESK (UI) ----------------------------+
| Company Intelligence | Sales Storyboard | Contact Desk | Template Studio     |
| Campaign Builder     | Media / Instagram Library | Engagement Analytics     |
+------------------------------------+-----------------------------------------+
                                     v
+----------------------------- EXISTING OUTREACH -----------------------------+
| render_resolved() | HTML->plain-text guard | WA-11/WA-12/WA-13 templates    |
| campaign + campaign_message tables | per-recipient status | retry            |
+------------------------------------+-----------------------------------------+
                                     v
+------------------------ SEND + TRACK (official only) -----------------------+
| WhatsApp Business Platform / approved provider -> webhooks -> states         |
| Email SMTP/IMAP existing path -> open pixel                                |
+------------------------------------+-----------------------------------------+
                                     v
+------------------------------ ANALYTICS ----------------------------------+
| selected/eligible/excluded/submitted/sent/delivered/read/failed/responded/  |
| interested/converted  (never inflate one state into another)                |
+----------------------------------------------------------------------------+
```

---

## 5. Modules

### Module A - Customer & Contact Desk
Reuse existing contacts; display Company, Contact Person, Mobile, Email, Designation, City/State, Industry, Products of Interest, Lead Source, Last Contacted, Engagement Status, WhatsApp Consent, Assigned To. Operations: search/filter, single + filtered selection, history, duplicate phone detection, exclusion of invalid/opted-out, preserve original IDs.

Import mapping for the observed workbooks:
- `NAME` -> contact_name (person names in mail lists).
- `Contact NO.` / `Contact` / `CONTACT NO` -> phone (last-10 normalized).
- `Email` / `Email no.` -> email (lowercased).
- `Company` / `COMPANY NAME` -> company.
- `Category`, `Call status`, `Requirements` -> engagement context (not consent).

### Module B - Company Intelligence
Company name/industry, website, address, city/state/PIN, Maps URL (stored or address-derived search URL only; never invent coordinates), contacts, product interests, orders/quotations, enquiries, outreach/response history, last contacted, next follow-up, sales owner.

### Module C - Sales Storyboard
Use actual stages: New Prospect -> Contacted -> Interested -> Quotation -> Follow-up -> Won/Lost. Filters: sales rep, industry, city/state, product interest, last contacted, campaign source, engagement status, next follow-up. Every card links to the existing company/contact/opportunity record.

### Module D - Outreach Template Studio
Preserve template IDs for `Product Range - Multi-product Showcase` and `Stretch Film - Product Introduction`. Features: create/edit/duplicate, multi-product select, contact variables, saved Instagram Reel URLs, website URL reuse, image/catalogue attachment, personalized preview, draft, WhatsApp approval status, version history. HTML is email-only; WhatsApp bodies must be plain text (`looks_html` guard).

Instagram link library seed records:
- Reel 01: `https://www.instagram.com/reel/DgRjgacgZMS/?utm_source=ig_web_copy_link&lqvp=MzRlODBiNWFlZA==&avpt=MzRlODBiNWFlZA==`
- Reel 02: `https://www.instagram.com/reel/DgXxq5ygh_8/?utm_source=ig_web_copy_link&dmpr=MzRlODBiNWFlZA==&avpt=MzRlODBiNWFlZA==`

Instagram links are sent as clickable links; do not assume the Reel can be attached as a WhatsApp media file.

### Module E - WhatsApp Campaign Builder
Campaign name/type, contact source, target industry, product selection, template, Instagram link, website, attachment, batch size, schedule, owner. Mandatory controls: eligibility check before queueing, dynamic account limits, provider rate limits, pause on quality warning/rate limit, retry transient errors (max 3), opt-out suppression, auditable history, manual approval. The 49-record batch is an internal queue chunk only.

### Module F - Engagement Analytics
Track Selected, Eligible, Excluded, Submitted, Sent, Delivered, Read, Failed, Responded, Interested, Converted. Do not report submitted as delivered or delivered as read. Link clicks only when reliable tracking exists.

---

## 6. Data contracts (examples to adapt)

```json
{
  "campaign_id": "CMP-2026-001",
  "campaign_name": "Stretch Film Introduction",
  "business_unit": "Kalika Enterprises",
  "contact_source": "kalika_enterprises/sales-contacts/",
  "template_id": "TPL-STRETCH-001",
  "product_ids": ["STRETCH-FILM"],
  "media": {"instagram_link_id": "IG-001", "website_url": "https://www.kalikaindia.com"},
  "execution": {
    "batch_size": 49,
    "concurrency": 1,
    "respect_platform_limits": true,
    "require_opt_in": true,
    "pause_on_quality_warning": true,
    "pause_on_rate_limit": true,
    "retry_transient_errors": true,
    "max_retry_attempts": 3,
    "manual_approval_required": true
  },
  "created_by": "existing_user_id"
}
```

```json
{
  "contact_id": "EXISTING-CONTACT-ID",
  "company_id": "EXISTING-COMPANY-ID",
  "mobile": "+91XXXXXXXXXX",
  "whatsapp": {
    "consent_status": "OPTED_IN",
    "consent_source": "WEBSITE_FORM",
    "consent_timestamp": "2026-12-01T10:00:00Z",
    "opt_out_timestamp": null
  },
  "campaign_eligibility": {
    "valid_number": true,
    "not_opted_out": true,
    "template_eligible": true,
    "eligible": true
  }
}
```

Consent values must come from recorded evidence. A missing consent column means `UNKNOWN`, not `OPTED_IN`.

---

## 7. Proposed API surface (adapt to existing routes)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/contacts/sales-new/` | Existing contacts (mapped from sales-contacts) |
| GET | `/api/companies/{id}/intelligence/` | Company details + Maps URL |
| GET | `/api/sales/storyboard/` | Storyboard on existing pipeline |
| GET | `/api/outreach/templates/` | Existing templates |
| POST | `/api/outreach/templates/` | Create template |
| PATCH | `/api/outreach/templates/{id}/` | Update template |
| GET/POST | `/api/outreach/media/` | Instagram links + media |
| POST | `/api/outreach/campaigns/` | Create campaign |
| POST | `/api/outreach/campaigns/{id}/preview/` | Personalized preview |
| POST | `/api/outreach/campaigns/{id}/approve/` | Approval |
| POST | `/api/outreach/campaigns/{id}/execute/` | Start execution |
| POST | `/api/outreach/webhooks/whatsapp/` | Status events (signature + dedupe) |
| GET | `/api/outreach/campaigns/{id}/analytics/` | Campaign analytics |

### 7.1 JSON response bundle (minimal, model-agnostic)

Published at `gs://kalika_enterprises/sales-metadata/customer-engagement-desk/`.
Each file is a compact response example for a distinct response model, grounded in the GCS sources.

| File | Response model | Records | Purpose |
|---|---|---:|---|
| `manifest.json` | BundleManifest | 9 files | Index, exact counts, supported models |
| `responses/contacts.response.json` | ContactsResponse | 6 | Masked sample contacts + aggregates |
| `responses/company_intelligence.response.json` | CompanyIntelligenceResponse | 3 | Company fields + Maps search URL |
| `responses/storyboard.response.json` | StoryboardResponse | 6 | Stage cards linked to existing pipeline |
| `responses/templates.response.json` | TemplateStudioResponse | 2 + 2 | Preserved templates + Instagram links |
| `responses/campaign.response.json` | CampaignResponse | 1 | 787 selected / 0 eligible (consent unknown) |
| `responses/message_status.response.json` | MessageStatusResponse | 1 | State machine example |
| `responses/analytics.response.json` | EngagementAnalyticsResponse | 11 metrics | Metric definitions + baseline |
| `responses/patterns.response.json` | EngagementPatternsResponse | 11 patterns | Chat/workbook patterns with evidence counts |

Supported model tiers (all must emit the same schema): local `qwen2.5:0.5b`, `qwen2.5:3b`,
`llama3.1:8b`; cloud `gemini-2.0-flash`, `gemini-2.5-flash`, `gemini-2.5-pro`; `gemma-4-27b-it`;
`echo` fallback. No model may invent contacts, consent, delivery or read state. Phone/email in
examples are masked; pattern counts are chat-line regex matches, not conversion counts.

---

## 8. Roadmap phases

| Phase | Workstream | Status | Dependency |
|---|---|---|---|
| P0 | Spec intake, repository audit, data reconciliation, roadmap + JSON publication | **DONE (deployed 2026-12-02)** | None |
| P1 | Contact Desk data foundation: reuse 8,796 contacts / 1,033 companies; map 787 phones + 351 emails; dedupe; consent scaffold (UNKNOWN default) | NEXT | Existing contact APIs |
| P2 | Company Intelligence + Maps + Sales Storyboard | NEXT | Company data + pipeline |
| P3 | Outreach Template Studio enhancements + Instagram library + media/catalogue | NEXT | Existing Outreach |
| P4 | WhatsApp Campaign Builder + consent/eligibility + 49-chunk queue + approval | NEXT | Templates + contacts + provider credentials |
| P5 | Engagement analytics + enquiry-to-order attribution | NEXT | Webhooks + sales data |
| P6 | Governance hardening + limited approved UAT send + sign-off | NEXT | P1-P5 |

**Deployment ledger**

| Item | Status |
|---|---|
| Spec intake + reconciliation | DONE |
| Roadmap markdown published to `gs://kalika_enterprises/sales-metadata/` | DONE |
| Metadata JSON published to `gs://kalika_enterprises/sales-metadata/` | DONE |
| Application code changes for P1-P6 | NOT STARTED |
| Production outbound send enablement | BLOCKED until consent + approved templates + UAT |

---

## 9. Compliance and security controls

- Preserve authentication, RBAC, business-unit/tenant boundaries, and audit.
- Restrict campaign approval to authorized roles.
- Protect phone numbers and personal data; redact PII in logs/prompts.
- Validate uploads (type/size); verify WhatsApp webhook signatures; dedupe events.
- Store credentials in Secret Manager / existing secrets config.
- Idempotency to prevent duplicate sends; immediate opt-out suppression.
- Use approved templates where required; follow provider limits; pause on restrictions.
- Never rotate numbers, randomize delays, or change sender identity to evade limits.
- Never automate unofficial WhatsApp Web sending.

---

## 10. Acceptance criteria

- [ ] Existing contacts load without duplication; 787 unique phones / 351 emails reconcile to existing IDs where possible.
- [ ] Company profiles show actual details and Maps links (no invented coordinates).
- [ ] Storyboard reflects the actual pipeline (no second pipeline).
- [ ] Both existing templates remain functional (IDs preserved).
- [ ] Both supplied Instagram links are reusable.
- [ ] Website, image, and catalogue attachments work.
- [ ] Contacts selectable by filters; ineligible/opted-out excluded.
- [ ] 49-record internal batch processes subject to platform limits.
- [ ] Duplicate sends prevented; statuses update only from provider webhooks.
- [ ] Replies and interested customers appear in the engagement timeline.
- [ ] Sales follow-ups link to the existing pipeline.
- [ ] RBAC, audit logging, and existing workflows remain intact.
- [ ] No consent is fabricated; missing consent shows `UNKNOWN`.

---

## 11. Refinements folded in from other branches

| Branch / file | Refinement applied here |
|---|---|
| `feature/outreach-module-refinement:OUTREACH_MODULE_GUIDE.md` | Six-stage guided send (Template -> Preview -> Contacts -> Channel -> Review -> Insights); channel chips All/Email/WhatsApp/Phone; phone ready at >= 8 digits; email normalization is syntax-only; WA-11/WA-13 feedback links; HTML-on-WhatsApp blocked. |
| `feature/knowledge-graph-review-uat:OUTREACH_MASTER.md` | App capability map; MarketingCompany -> CampaignMessage -> Campaign model; analytics computed from real rows; HTML-only guard; route-order lesson (`/campaigns/analytics` before `/campaigns/{id}`); local snapshot counts (8,796 contacts / 1,033 companies / 26 templates). |
| `sales-gcp-migration:docs/IMPLEMENTATION_ROADMAP.md` | Security/governance/SLM routing baseline; guardrail layers; PII redaction; cost-optimised model tiers; backend test baseline (57 tests, 74% coverage at that branch). |
| `feature/oct-roadmap-metadata:ROADMAP.md`, `PROJECT_STATUS_AND_FUTURE_SCOPE.md` | Production context (Cloud Run `kalisoft-sales`, Cloud SQL, asia-south1); existing auth/OAuth contract; phased delivery framing. |
| `docs/hardware-discovery-gcs-stats:docs/new-sales-updates/Hardware_USB_GCS_Data_Stats_And_Patterns.md` | Live GCS object/byte stats; contact-intent concentration and funnel drop-off patterns; evidence-class discipline (observed vs sample vs candidate). |
| `sales-gcp-migration:data/all-metadata/SALES_LEAD_METADATA.md` | Mission/funnel framing; human-in-the-loop approvals for price, technical acceptance, compliance, credit. |

---

## 12. Verification commands

```powershell
# Confirm source objects
gcloud storage ls "gs://kalika_enterprises/Contacts/Sales-new/"
gcloud storage ls "gs://kalika_enterprises/sales-contacts/"
gcloud storage ls "gs://kalika_enterprises/sales-metadata/"

# Confirm published roadmap + metadata
gcloud storage ls "gs://kalika_enterprises/sales-metadata/Kalika_Customer_Engagement_Desk_*"

# Recompute workbook stats (Python 3.14 + pandas 3.0.5 + openpyxl 3.1.5)
python -c "import pandas as pd; print(pd.ExcelFile('RECENT_marketing_list_kalika.xlsx').sheet_names)"
```

Exact per-sheet and union numbers are also stored in `Kalika_Customer_Engagement_Desk.json` so the markdown and JSON cannot drift silently.

---

## 13. Official references

- WhatsApp Business Messaging Policy: https://business.whatsapp.com/policy
- WhatsApp Business Platform: https://developers.facebook.com/docs/whatsapp/
- WhatsApp Cloud API: https://developers.facebook.com/docs/whatsapp/cloud-api/
- WhatsApp templates: https://developers.facebook.com/docs/whatsapp/message-templates/
- Google Maps URLs: https://developers.google.com/maps/documentation/urls
