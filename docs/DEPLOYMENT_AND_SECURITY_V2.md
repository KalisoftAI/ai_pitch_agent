# Kalisoft AI Sales Pipeline — v2.1 Unified Architecture & Deployment Guide

> **Live Production URL:** [https://kalisoft-sales-19782268668.asia-south1.run.app/](https://kalisoft-sales-19782268668.asia-south1.run.app/)  
> **GCP Project:** `gen-lang-client-0132243782` (Number: `19782268668`) | **Region:** `asia-south1` (Mumbai)  
> **Primary Repository:** `aisolutions-hash/ai_pitch_agent` (Account: `ai.solutions@kalisoftai.in`)  
> **Release Version:** `v2.1.0-cloudrun-production`

---

## 1. System Architecture & Feature Matrix

The Kalisoft AI Sales platform integrates field operations, automated marketing, customer intelligence, and executive dispatch workflows into an enterprise-grade, cost-optimized Cloud Run service.

```
                              +---------------------------------------+
                              |         Cloud Run Production          |
                              |  (kalisoft-sales / asia-south1)       |
                              +-------------------+-------------------+
                                                  |
                  +-------------------------------+-------------------------------+
                  |                               |                               |
        +---------v---------+           +---------v---------+           +---------v---------+
        |   Field Tracker   |           |  Customer Stories |           | Video & Social AI |
        | & Goals Dashboard |           | & Dynamic WA Bar  |           | (Continuous Learn)|
        +-------------------+           +-------------------+           +-------------------+
                  |                               |                               |
        +---------v---------+           +---------v---------+           +---------v---------+
        |  Sales Readiness  |           | Instor Mail Desk  |           | Outreach & Multi- |
        | & Weekly Forecast |           | (IMAP / Sync Ops) |           | Channel Campaign  |
        +-------------------+           +-------------------+           +-------------------+
                  |                               |                               |
                  +-------------------------------+-------------------------------+
                                                  |
                               +------------------v------------------+
                               |     Google Cloud Storage (GCS)      |
                               | - gs://kalika_enterprises/          |
                               | - gs://sales-crm/                   |
                               +-------------------------------------+
```

### Core Feature Modules:
1. **Customer Storypoints & Expressive WhatsApp Bar**:
   - Real-time synthesis with tone selection (`expressive_humor`, `industrial_showcase`, `video_reel`).
   - Anti-Ban Rate Limiter: Safe cap of **49 messages/day** with **30-second inter-message pacing**.
   - 1-Click Live Test Dispatch buttons for 4 verified executives/clients:
     - `9284238738`: Amit Shinde (Jabil India / Operations - IndoSpace Ranjangaon)
     - `7070242402`: Rahul Deshmukh (Mahindra Accelo / SCM - Supa MIDC)
     - `9096114805`: Suresh Kulkarni (FIAT India - Chandrakant Gadekar desk)
     - `9096134805`: Prashant Gaikwad (Kflex India - Vikas Kumbharkar desk)
2. **AI Video Scripts & Social Studio**:
   - Generates multi-channel short video scripts (Instagram Reels, YouTube Shorts, LinkedIn Posts).
   - Continuous Learning Loop: Interactive 1–5 star rating and feedback notes that refine the prompt engine.
   - Dual-tier cost routing: Gemini 2.5 Flash-Lite (\$0.0004/call) with deterministic offline SLM fallback (\$0.00).
3. **Autonomous Sales Forecasting & Readiness Dashboard**:
   - Key KPIs: 210 MT Target, 185 MT Projected Tonnage, ₹2.96 Cr Pipeline Value, 88.1% Readiness Index.
   - Territory breakdown across Supa MIDC & IndoSpace Ranjangaon.
   - Executive performance metrics for **Chandrakant Gadekar** and **Vikas Kumbharkar**.
   - Syncs weekly intelligence directly to `gs://sales-crm/Sales_Intelligence_Analysis/weekly_sales_forecast.json` and `gs://kalika_enterprises/Contacts/Sales-new/sales_readiness.json`.
4. **Sales Ops Mail Desk (Instor India Pvt. Ltd.)**:
   - Incremental IMAP mail sync with rate workbook and PDF RFQ parsing.
5. **Customer Engagement Desk & Knowledge Graph**:
   - Ingests customer metadata, field visits, and quotation statuses into graph nodes.

---

## 2. Security & Compliance Architecture

The service runs under strict zero-trust enterprise security standards on Google Cloud Run:

- **Workload Identity Federation (WIF)**:
  - Direct passwordless OIDC token exchange between GitHub Actions and GCP Service Account `kalisoft-sales-run@gen-lang-client-0132243782.iam.gserviceaccount.com`.
  - Configured provider: `projects/19782268668/locations/global/workloadIdentityPools/github/providers/github-provider`.
  - Authorized repositories: `aisolutions-hash/ai_pitch_agent` and `KalisoftAI/ai_pitch_agent`.
- **HTTP Security Headers (Enforced at Edge & Middleware)**:
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS)
  - `Content-Security-Policy: default-src 'self'; ...` (CSP)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: same-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Google Secret Manager Integration**:
  - `SECRET_KEY`, `DATABASE_URL`, `GMAIL_APP_PASSWORD_KALIKA`, `GEMINI_API_KEY`, and WhatsApp credentials are automatically resolved and injected at container runtime without hardcoding.

---

## 3. CI/CD Pipeline Comparison & Best Practice

| Approach | Build Location | Cost / Month | Deployment Latency | Recommended? |
|---|---|---|---|---|
| **GitHub Actions -> Artifact Registry -> Cloud Run** (Active `.github/workflows/cd.yml`) | GitHub Runners | **\$0.00** (Free tier) | ~90s | **YES (Recommended)** |
| **Cloud Build Trigger** (`cloudbuild.fastapi.yaml`) | Google Cloud Build | \$0.003 / build-min | ~120s | Optional backup |

---

## 4. Live Health & Endpoint Verification

Automated probes verified against the production deployment:

```bash
# Health check probe
curl -s -i "https://kalisoft-sales-19782268668.asia-south1.run.app/api/health"
# Status: 200 OK
# Response: {"status":"healthy","database":"ok","gcs_available":true,"mail_sending_configured":true}

# Public Secure Signed Catalog probe
curl -s -i "https://kalisoft-sales-19782268668.asia-south1.run.app/api/public/catalog/catalog"
# Status: 307 Temporary Redirect -> Signed GCS URL (1h expiry)
```
