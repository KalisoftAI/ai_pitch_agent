# ===========================================================================
# Single-container Cloud Run image: Nginx + FastAPI + Baileys WhatsApp API
# ===========================================================================
# Container roles
#   Nginx   : $PORT (8080), 0.0.0.0  -> the only ingress container port
#   uvicorn : 127.0.0.1:8000        -> FastAPI (/api/*, /docs in non-prod)
#   Node    : 127.0.0.1:3001        -> Baileys API (NEVER routed by Nginx)
#
# PID 1 is supervisord, so Cloud Run's SIGTERM reaches the supervisor, which
# stops Nginx -> uvicorn -> Baileys in that order (see supervisord.conf).
#
# Build from repo root:
#   docker build -f deploy/single-service/Dockerfile -t IMAGE .
# ===========================================================================

# ---------------------------------------------------------------------------
# Stage 1: build the React/Vite SPA into sales_fastapi/static
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# vite.config.js: base "/static/", outDir "../sales_fastapi/static"
RUN npm run build

# ---------------------------------------------------------------------------
# Stage 2: runtime (Python + Node + Nginx + supervisord)
# ---------------------------------------------------------------------------
FROM python:3.12-slim AS runtime

ARG NODE_VERSION=24.11.1
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8080 \
    FASTAPI_PORT=8000 \
    BAILEYS_PORT=3001 \
    BAILEYS_API_URL=http://127.0.0.1:3001 \
    AUTH_BACKEND=gcs \
    GCS_AUTH_PREFIX=whatsapp/auth \
    MAX_BODY=1m

WORKDIR /app

# System packages: nginx (ingress), supervisor deps via pip, envsubst for the
# nginx template, libpq5 for psycopg2, curl + xz-utils for the Node tarball.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       nginx gettext-base libpq5 ca-certificates curl xz-utils \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
       | tar -xJ -C /usr/local --strip-components=1 \
    && node --version && npm --version

# Python runtime deps + the process supervisor (PID 1).
COPY requirements-sales.txt ./
RUN pip install --no-cache-dir -r requirements-sales.txt supervisor

# Node runtime deps (Baileys, qrcode-terminal, @google-cloud/storage for the
# persistent GCS auth state). --omit=dev keeps the image small.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Application source. No secrets, no .env, no local DB, no auth_info_baileys.
COPY sales_fastapi ./sales_fastapi
COPY migrations ./migrations
COPY alembic.ini run.py pytest.ini ./
COPY whatsapp-api-server.js baileys_gcs_auth.mjs ./
# Replace the checked-in static output with a clean Vite build (emptyOutDir).
RUN rm -rf /app/sales_fastapi/static
COPY --from=frontend-builder /build/sales_fastapi/static ./sales_fastapi/static

# Supervisor + Nginx + entrypoint.
COPY deploy/single-service/supervisord.conf /app/supervisord.conf
COPY deploy/single-service/nginx.conf.template /app/nginx.conf.template
COPY deploy/single-service/entrypoint.sh /app/entrypoint.sh
COPY deploy/single-service/health-monitor.sh /app/health-monitor.sh
RUN chmod +x /app/entrypoint.sh /app/health-monitor.sh

# Ephemeral writable scratch dirs. Everything durable lives in Cloud SQL / GCS.
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/data /app/gcs_data /app/logs /var/lib/nginx /var/log/nginx /run \
    && chown -R appuser:appuser /app /var/lib/nginx /var/log/nginx

# Nginx master runs as root (supervisord is root); uvicorn/Node run as appuser.
EXPOSE 8080
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/_nginx_health" || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
