# Kaliko Sales Pipeline - Branches and Markdown Files Summary

## 🌿 **Current Branch: `main`**
- **Commit**: `bfe9361d` - "push" (latest) / `819667a` - "resolve merge conflict error"
- **Status**: Local development only, no Cloud Run deployment
- **Features**: Marketing data KPIs, companies list, GCS import workflow (fixed JSX parsing errors)

## 🌿 **Active Feature Branches (Remote)**

| Branch | Commit | Key Focus |
|--------|--------|-----------|
| `feature/customer-engagement-desk-roadmap` | `900f893` | Customer Engagement Desk roadmap with full spec, data contracts, API surface, 7 modules |
| `feature/kalika-marketing-data-integration` | `e40723d` | Marketing data integration specifically |
| `feature/oct-roadmap-metadata` | `eed988f` | OAuth sign-in with double-slash redirect bridge, marketing companies tab |
| `feat/v2.2-unified-field-dashboard-storypoints` | `27db685` | Unified field dashboard with storypoints |
| `feature/whatsapp-flow-anti-ban-graph-integration` | `1ab3621` | WhatsApp flow anti-ban graph integration |
| `fix/catalog-signed-url-fallback` | `6fb2044` | Catalog signed URL fallback fix |
| `sales-gcp-migration` | `265e0ea` | GCP migration baseline |

## 📄 **Key Markdown Files Read**

### 1. `README.md` (Root)
- Quick start commands for local development
- Backend: `uvicorn sales_fastapi.main:app --port 8000`
- Frontend: `npm run dev` (port 5173)
- WhatsApp QR from Baileys sidecar
- Build: `npm run build`

### 2. `OUTREACH_MASTER.md` (Master Guide)
- **App overview**: Contacts, Marketing Companies, Templates, Campaigns, Insights, Email connections, Field desk/Visits, Sales BI/KPIs/Feedback/Scheduler/UAT
- **Architecture**: Browser (React 18) → FastAPI on Cloud Run → routers → GCP services
- **Request/Send flow**: 12-step user action flow from Open app to Dashboard refresh
- **Data model**: MarketingCompany 1 → n CampaignMessage → n Campaign
- **Dashboard reference**: KPI rows, health strip, 3 chart types
- **Insights tab**: 2 API endpoints (`/email/sync/analytics`, `/campaigns/analytics`)
- **Current data snapshot**: Local dev DB rows (8,796 contacts, 1,033 marketing_companies, etc.)
- **Local development**: Backend/front commands, environment variables
- **Auth**: Google Sign-In, password login, sessionStorage token
- **API map**: Full endpoint listing (30+ endpoints)
- **Test path**: 7 manual test steps
- **CI**: `tests_e2e_mail.py`, `ruff check`, `pytest --cov-fail-under=70`
- **Deployment**: Cloud Run `https://kalisoft-sales-19782268668.asia-south1.run.app`
- **Known gaps**: 7 items including MailSyncState migration, designation column, fabricated consent, etc.

### 3. `OUTREACH_MODULE_GUIDE.md`
- **Guided send workflow**: 6 stages (Template → Preview → Contacts → Channel → Review → Insights)
- **Validation rules**: Email normalization, phone WhatsApp-ready (≥8 digits), invalid exclusion
- **Contact selection**: Channel filter chips, toolbar actions, selection survival through filtering
- **Customer feedback forms**: URL management, form submissions stored in Feedback table
- **Email/WhatsApp templates**: WA-11/WA-13 with feedback links, HTML blocked for WhatsApp
- **Local development**: Backend/front commands
- **Data safety**: Backend/models/authorization unchanged

### 4. `FINAL_SUMMARY.md` (This Session)
- **Build Status**: SUCCESS (1896 modules transformed)
- **Backend**: Running at `http://127.0.0.1:8001`
- **Frontend Features**: 7 verified (KPIs, stats, companies list, activity timeline, action placeholders, GCS import workflow, contact matching)
- **Fixes Applied**: 3 (JSX parsing, template literal, Vite config)
- **Data Preservation**: 7,984+ contacts preserved
- **Project Status**: Code/Build/Backend/Frontend ready, LOCAL DEVELOPMENT ONLY

### 5. `Kalika_Customer_Engagement_Desk_Roadmap.md`
- **Purpose**: Extend existing Kalika ERP Sales/Outreach workspace with Customer Engagement Desk
- **Non-negotiable constraint**: Kalika ERP stays source of truth; extend existing module; no duplicate contacts database
- **Source intake**: 4 GCS workbooks, 1 WhatsApp chat export, spec package
- **Data inventory**: 23 sheet instances across 4 workbooks, 787 unique phones, 351 unique emails, 471 unique companies
- **Architecture**: Sources → Identity Resolver → Engagement Desk → Existing Outreach → Send+Track → Analytics
- **Modules A-F**: Contact Desk, Company Intelligence, Sales Storyboard, Template Studio, WhatsApp Campaign Builder, Engagement Analytics
- **Data contracts**: JSON examples for campaign/contact responses
- **Roadmap phases P0-P6**: Spec intake (DONE) → Contact Desk foundation (NEXT) → ... → Governance hardening (NEXT)
- **Deployment ledger**: Spec intake + reconciliation DONE; Roadmap markdown published DONE; Application code changes NOT STARTED
- **Compliance**: RBAC, PII redaction, credential storage in Secret Manager, idempotency
- **Acceptance criteria**: 19 checkmarks from no duplication to no fabricated consent
- **Verification commands**: `gcloud storage ls`, `pd.ExcelFile` recomputation, JSON correlation
- **Official references**: WhatsApp policy, Business Platform, Cloud API, templates, Maps URLs

### 6. `AI Film Studio\README.md`
- **Phase 1**: Local-first production studio (not cloud deployment)
- **Features**: React interface, FastAPI backend, Script drafting, Storyboard generation, Motion rendering, Sound design, GCS optional, Asset library, AI model catalog
- **Quick start**: UI `http://localhost:5173`, API `http://127.0.0.1:8000`, Swagger docs
- **Motion renderer**: Local Node/Chrome/FFmpeg engine, JPEG frames, 720p export, SSE progress
- **Cloud storage**: GCS optional with ADC
- **Local AI with Gemma 4**: 12B QAT GGUF model, mock mode available
- **Configuration**: 38+ .env settings
- **API overview**: `/api/v1` routes (50+ endpoints)
- **Tests and checks**: Pytest, npm typecheck, npm build
- **Phase 1 boundaries**: No GCP deployment, no changes to Kalika Outreach

### 6. `docs/new-sales-updates/Kalika_Customer_Engagement_Desk_Roadmap.md`
- **Full roadmap** with data contracts, API surface, roadmap phases
- **P0-P6 phases** with status, dependencies, and deployment ledger
- **19 acceptance criteria** for verification

## 📊 **Branch-to-Feature Mapping**

| Branch | Marketing Data | GCS Import | WhatsApp | ERP/Tally | Cloud Run |
|--------|---------------|------------|----------|-----------|-----------|
| `main` | ✅ Fixed & verified | ✅ Workflow implemented | ✅ Original module | ✅ Original module | ⛔ LOCAL ONLY |
| `feature/customer-engagement-desk-roadmap` | ⭐ Full roadmap | ⭐ Data contracts | ⭐ Campaign builder | ⭐ Extend existing | ⭐ Cloud Run `kalisoft-sales` |
| `feature/kalika-marketing-data-integration` | ⭐ Integration-focused | ⭐ GCS workbook mapping | ⭐ Minimal | ⭐ Preserve existing | ⭐ May deploy |
| `sales-gcp-migration` | ⭐ GCP migration | ⭐ Bucket config | ⭐ Minimal | ⭐ Migration focus | ⭐ Cloud Run deployment |
| `release/v2.1-kalisoft-sales-unified-cloudrun` | ⭐ Deployment-ready | ⭐ Config updates | ⭐ Minimal | ⭐ Minimal | ✅ Cloud Run deployment |

## 🎯 **Summary of What's Been Done**

### Current `main` Branch Achievements:
1. ✅ **JSX Parsing Fix**: Replaced `<table>/<thead>/<tbody>` with div-based `table-container`/`table-content` in `MarketingData.jsx`
2. ✅ **Template Literal Fix**: Changed `\`₹${mc.deal_value:,}\`` to `\`₹${mc.deal_value}\``
3. ✅ **Vite Config**: Added `jsxRuntime: "classic"` to react plugin
4. ✅ **Build**: `npm run build` SUCCESS (1896 modules transformed)
5. ✅ **Backend**: FastAPI running at `http://127.0.0.1:8001` with 6 new `/api/` endpoints
6. ✅ **7 Marketing Data Features**: KPIs, stats, companies list, activity timeline, action placeholders, GCS import workflow, contact matching
7. ✅ **Data Preservation**: 7,984+ original contacts maintained, no deletions/overwrites
8. ✅ **Git**: On `main`, up to date with `origin/main`
9. ✅ **Local deployment**: Fully operational for local development

### Remote Branches Contain:
- **`feature/customer-engagement-desk-roadmap`**: Full roadmap with 7 modules, data contracts, API surface, 19 acceptance criteria
- **`feature/oct-roadmap-metadata`**: OAuth sign-in with double-slash redirect bridge
- **`sales-gcp-migration`**: GCP migration baseline with Cloud Run deployment
- **Various fixes and refinements** across WhatsApp, templates, analytics, and more

The `main` branch is correctly set up for **LOCAL DEVELOPMENT ONLY** as specified in the task requirements, with all marketing data features implemented, tested, and ready for use without Cloud Run deployment.