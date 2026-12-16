#!/bin/sh
# Entrypoint for the single-container Cloud Run service.
# PID 1 becomes supervisord (exec), so Cloud Run's SIGTERM reaches the
# supervisor and all three children get a graceful stop.
set -eu

# Cloud Run injects PORT (8080) into the ingress container. Save it for Nginx,
# then repoint PORT to the Baileys sidecar, because whatsapp-api-server.js
# reads `process.env.PORT`. This avoids the classic 8080/3001 collision.
export INGRESS_PORT="${PORT:-8080}"
export FASTAPI_PORT="${FASTAPI_PORT:-8000}"
export BAILEYS_PORT="${BAILEYS_PORT:-3001}"
export PORT="$BAILEYS_PORT"

# Internal wiring (never exposed by Nginx).
export BAILEYS_API_URL="${BAILEYS_API_URL:-http://127.0.0.1:${BAILEYS_PORT}}"
export API_KEY="${BAILEYS_API_KEY:-}"          # Node sidecar expects API_KEY
export BAILEYS_API_KEY="${BAILEYS_API_KEY:-}"  # FastAPI sends x-api-key
export BAILEYS_WEBHOOK_SECRET="${BAILEYS_WEBHOOK_SECRET:-}"
export WEBHOOK_URL="${WEBHOOK_URL:-}"

# Persistent auth state (GCS SDK, NOT the ephemeral container filesystem).
export AUTH_BACKEND="${AUTH_BACKEND:-gcs}"
export GCS_AUTH_BUCKET="${GCS_AUTH_BUCKET:-}"
export GCS_AUTH_PREFIX="${GCS_AUTH_PREFIX:-whatsapp/auth}"
# Unique per container instance (NOT K_REVISION, which is shared by all
# instances of a revision). Used as the owner id of the session lease.
export INSTANCE_ID="${INSTANCE_ID:-$(cat /proc/sys/kernel/random/uuid)}"

export MEDIA_ROOT="${MEDIA_ROOT:-/app/data}"
export MAX_RECONNECT_ATTEMPTS="${MAX_RECONNECT_ATTEMPTS:-5}"
export MAX_BODY="${MAX_BODY:-1m}"

if [ "$AUTH_BACKEND" = "gcs" ] && [ -z "$GCS_AUTH_BUCKET" ]; then
  echo "FATAL: GCS_AUTH_BUCKET is required when AUTH_BACKEND=gcs" >&2
  exit 1
fi
if [ -z "$BAILEYS_API_KEY" ]; then
  echo "WARN: BAILEYS_API_KEY is empty; the sidecar will be loopback-only (still private on Cloud Run)" >&2
fi

# Render the Nginx config with the ingress port and body-size limit.
envsubst '${INGRESS_PORT} ${MAX_BODY}' \
  < /app/nginx.conf.template > /etc/nginx/nginx.conf

echo "[entrypoint] ingress=${INGRESS_PORT} nginx | fastapi=127.0.0.1:${FASTAPI_PORT} | baileys=127.0.0.1:${BAILEYS_PORT} | auth=${AUTH_BACKEND} | instance=${INSTANCE_ID}"

exec /usr/local/bin/supervisord -n -c /app/supervisord.conf
