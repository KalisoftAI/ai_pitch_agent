# Kalika & Kalisoft AI — Unified Revenue Workspace & Sales Ops CRM

An enterprise-grade, serverless sales intelligence and revenue execution workspace built with **FastAPI** and **React 18 (Vite)**, deployed globally on **Google Cloud Platform (Cloud Run)** with $0.00 base cost architecture.

---

## 🏛️ Comprehensive ASCII Architecture & GCP Environment Flow

```ascii
+====================================================================================================================+
|                                    CLIENT VIEWPORT & USER INTERACTION LAYER                                        |
+====================================================================================================================+
|                                                                                                                    |
|   +---------------------------------------+             +------------------------------------------------------+   |
|   |   MOBILE VIEWPORT (Responsive SPA)    |             |       DESKTOP & TABLET WORKSPACE                     |   |
|   |   - Collapsible Story Points Hub      |             |   - Two-Column Executive Overview                    |   |
|   |   - Segmented Voice / Visits Toggles  |             |   - Real-time Knowledge Graph Review (8 Nodes / 13)  |   |
|   |   - Compact Metric Cards (2x2 Grid)   |             |   - Interactive Tally Sales Register (Rs 2.38 Cr)    |   |
|   |   - GCS & Cron Schedule Modal Sheets  |             |   - Expressive WhatsApp Video Script Generator       |   |
|   +---------------------------------------+             +------------------------------------------------------+   |
|                                       \                     /                                                      |
|                                        \                   /                                                       |
|                                  HTTPS / TLS 1.3 (WSS Streaming)                                                   |
|                                                  v                                                                 |
+====================================================================================================================+
|                              GOOGLE CLOUD PLATFORM (GCP) RUNTIME INFRASTRUCTURE                                    |
|                               Project: gen-lang-client-0132243782 (19782268668)                                    |
|                                          Region: asia-south1 (Mumbai)                                              |
+====================================================================================================================+
|                                                                                                                    |
|   +------------------------------------------------------------------------------------------------------------+   |
|   | CLOUD RUN SERVERLESS SERVICE (kalisoft-sales-run@gen-lang-client-0132243782.iam.gserviceaccount.com)       |   |
|   | Live URL: https://kalisoft-sales-19782268668.asia-south1.run.app/                                         |   |
|   |                                                                                                            |   |
|   |   +--------------------------+   +----------------------------+   +------------------------------------+   |   |
|   |   |  FastAPI Async Backend   |   |   Identity & Multi-Tenant  |   |   Background Automation Sweeper    |   |   |
|   |   |  - Port 8080 (ASGI)      |   |   - Google Sign-In (OAuth) |   |   - Cron Queue (In-Memory/Redis)   |   |   |
|   |   |  - Static Assets Bundle  |   |   - ai.solutions@kalisoftai|   |   - 04:00 UTC ERP & Contact Sync   |   |   |
|   |   |  - 40+ API Endpoints     |   |   - Master 8,796 Contacts  |   |   - 06:30 UTC YouTube Signal Scan  |   |   |
|   |   |  - Web Speech Intake     |   |   - Admin Role Federation  |   |   - 09:00 UTC WhatsApp Dispatch    |   |   |
|   |   +--------------------------+   +----------------------------+   +------------------------------------+   |   |
|   +------------------------------------------------------------------------------------------------------------+   |
|                                   |                              |                                                 |
|                 SQL Database Pool |                              | GCS Streaming / JSON REST                       |
|                                   v                              v                                                 |
|   +---------------------------------------+   +----------------------------------------------------------------+   |
|   | SQLite / PostgreSQL Database Pool     |   | GCP CLOUD STORAGE (GCS) MEDALLION DATA LAKE                    |   |
|   | - 8,796 Master Multi-Tenant Contacts  |   |                                                                |   |
|   | - 128 Tally Ledger Invoices           |   |   [ GOLD PRODUCTION CRM LAKE ]                                 |   |
|   | - 51 Industrial Visit History Records |   |   gs://sales-crm/                                              |   |
|   | - 12 Verified Knowledge Graph Nodes   |   |   - Sales_Intelligence_Analysis/ (Curated CRM & Metrics)       |   |
|   | - Executive Story Points & Actions    |   |                                                                |   |
|   +---------------------------------------+   |   [ SILVER INTAKE & DROPZONE LAKE ]                            |   |
|                                               |   gs://kalika_enterprises/                                     |   |
|                                               |   - Contacts/Sales-new/ (Raw Ingestion & Daily Updates)        |   |
|                                               |                                                                |   |
|                                               |   [ BRONZE RAW EXPORTS LAKE ]                                  |   |
|                                               |   gs://kalisoftai-datahub/                                     |   |
|                                               |   - raw-exports/ (Cold Scrapes & Audit Archive)                |   |
|                                               +----------------------------------------------------------------+   |
|                                                                          |                                         |
+==========================================================================|=========================================+
|                           AI REASONING & EXTERNAL GATEWAYS LAYER         |                                         |
+==========================================================================|=========================================+
|                                                                          v                                         |
|   +-----------------------------------+  +------------------------------------+  +-----------------------------+   |
|   |   GOOGLE GEMINI FLASH-LITE / GEMMA|  |   META WHATSAPP DISPATCH GATEWAY   |  |   GOOGLE DATA API V3        |   |
|   |   - Sub-second Intent Scoring     |  |   - Token Bucket Jitter Dispatch   |  |   - Low-Quota Keyword Scans |   |
|   |   - Expressive B2B Copywriting    |  |   - 49 msgs/day Hard Cap Rate-Limit|  |   - Industrial Video Signals|   |
|   |   - Video Script & Reel Synthesis |  |   - 4-12 min Anti-Ban Jitter Delay |  |   - Procurement Lead Alerts |   |
|   +-----------------------------------+  +------------------------------------+  +-----------------------------+   |
|                                                                                                                    |
+====================================================================================================================+
```

---

## 👥 Stakeholder Story Points & Field Operations Hub

The workspace consolidates execution milestones across primary operational heads:

| Stakeholder | Designation / Territory | Milestone Status | Active Focus & Story Points |
| :--- | :--- | :--- | :--- |
| **Pooja** | ERP-V1 & Sales Ops Lead | 🟡 **In Progress** | • Reconciliation of ERP-V1 data with 8,796 master contacts.<br>• Automated GCS sales integration stream (`gs://sales-crm/`). |
| **Vishal Sir** | Strategic Sales Head | 🟢 **Completed** | • **~4,000 Milestone Industrial Plant Visits** achieved.<br>• Scaling re-order pipeline across Pune & MIDC automotive clusters. |
| **Chandrakant Gadekar** | Senior Field Executive | 🔵 **Active** | • Chakan, Talegaon & Sambhajinagar industrial corridors.<br>• Sample roll delivery and ISO VCI certification sign-offs. |
| **Vikas Kumbharkar** | Senior Field Executive | 🔵 **Active** | • Ranjangaon IndoSpace & Supa MIDC industrial zone.<br>• Heavy-duty tarpaulins & 23-micron stretch wrapping procurement POs. |

---

## 📱 Mobile-First UX & Toggle Abstractions

1. **Collapsible Story Points Hub (`<StoryPointsHub>`)**:
   - Single-tap accordion to view team milestones without pushing primary action cards off-screen.
2. **Segmented Field Desk (`<FieldDesk>`)**:
   - Seamlessly toggle between **Voice Intake & Approvals** (Speech-to-Text) and **Plant Visits Tracker** (4,000+ visit history) with 0-friction tab switches.
3. **Modal Pop-up Sheets (`<SyncDetailsModal>`)**:
   - GCS Bucket mapping (`gs://sales-crm/`, `gs://kalika_enterprises/`, `gs://kalisoftai-datahub/`) and cron schedules reside in an on-demand modal sheet.
4. **Critical Action Alerts Banner (`<CriticalAlertsBar>`)**:
   - Automatically surfaces only high-priority RFQs, pending dispatch alerts, and pending field notes with 1-click CTA routing.

---

## 🚀 Quick Start & Local Development

### 1. Backend Server (FastAPI)
```powershell
python -m uvicorn sales_fastapi.main:app --reload --port 8000
```

### 2. Frontend Development (Vite)
```powershell
cd frontend
npm install
npm run dev
```

### 3. Production Build
```powershell
cd frontend
npm run build
```
*Compiles optimized SPA assets into `sales_fastapi/static/assets/`.*

---

## ☁️ Google Cloud Run Deployment

```powershell
gcloud run deploy kalisoft-sales `
  --source . `
  --region asia-south1 `
  --project gen-lang-client-0132243782 `
  --allow-unauthenticated
```

**Live Production URL:** [https://kalisoft-sales-19782268668.asia-south1.run.app/](https://kalisoft-sales-19782268668.asia-south1.run.app/)
