# Kalika Outreach

Sales / Outreach workspace: FastAPI backend + React (Vite) frontend, deployed on Cloud Run.

All documentation has been consolidated into **[OUTREACH_MASTER.md](OUTREACH_MASTER.md)**:
architecture, local setup, environment variables, API map, the end-to-end outreach workflow,
testing commands, deployment notes and known gaps.

Quick start (one command — starts backend, frontend and the Baileys WhatsApp sidecar):

```powershell
.\scripts\run-local.ps1
```

Or start each process yourself:

```powershell
C:\Python314\python.exe -m uvicorn sales_fastapi.main:app --reload --port 8000
npm --prefix frontend install
npm --prefix frontend run dev
npm install                # root deps for the Baileys sidecar (port 3001)
npm run api
```

The WhatsApp QR comes from the Baileys sidecar, not from FastAPI: select the
Baileys integration in the Outreach WhatsApp tab, click **Connect WhatsApp**,
and scan the QR with WhatsApp → Linked devices → Link a device. The QR refreshes
about every 30s, so use **Refresh QR** if it expires. Session state is stored in
`auth_info_baileys/` (gitignored); only one process may use it at a time.

Build for production (served by FastAPI from `/static/assets`):

```powershell
npm --prefix frontend run build
```
