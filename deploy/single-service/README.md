# Single-service Cloud Run artifacts

Production configuration for running Nginx + FastAPI + Baileys WhatsApp API in
**one** Cloud Run container. **No cloud resources have been changed.**

| File | Purpose |
| --- | --- |
| `Dockerfile` | Multi-stage production image (Vite build → Python/Node/Nginx/supervisord) |
| `Dockerfile.dockerignore` | Dockerfile-specific build-context exclusions |
| `entrypoint.sh` | `PORT` collision fix, internal env wiring, Nginx rendering, exec supervisord |
| `nginx.conf.template` | Ingress on `$PORT`; `/api` → uvicorn; `/static` → Vite build; no route to :3001 |
| `supervisord.conf` | Three supervised processes, restart + graceful-stop ordering |
| `cloudrun-service.yaml` | min=1, max=1, concurrency=1, CPU always allocated, Cloud SQL, secrets |
| `cloudbuild.single.yaml` | Build + push **only** (no deploy step) |

Full audit, verdict, risk analysis, persistence investigation, requirement
mapping, and the (unexecuted) deployment procedure:
**[docs/SINGLE_SERVICE_DEPLOYMENT.md](../../docs/SINGLE_SERVICE_DEPLOYMENT.md)**.

Runtime code lives at the repo root (`whatsapp-api-server.js`,
`baileys_gcs_auth.mjs`, `sales_fastapi/`).
