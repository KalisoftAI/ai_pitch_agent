#!/bin/sh
# Process health monitor for the single-container Cloud Run service.
# supervisord already restarts crashed processes (autorestart=true); this adds
# liveness checks for hung processes: if Baileys /health or FastAPI /api/health
# stops responding, ask supervisord to restart that program. Logs go to Cloud
# Logging via supervisord's stdout/stderr.
set -u

BAILEYS_PORT="${BAILEYS_PORT:-3001}"
FASTAPI_PORT="${FASTAPI_PORT:-8000}"
SUPERVISOR_CONF="/app/supervisord.conf"

# Give baileys (priority 10), fastapi (20) and nginx (30) time to come up.
sleep 45
baileys_fails=0
fastapi_fails=0

while true; do
  if curl -fsS -m 3 "http://127.0.0.1:${BAILEYS_PORT}/health" >/dev/null 2>&1; then
    baileys_fails=0
  else
    baileys_fails=$((baileys_fails + 1))
    echo "[health-monitor] Baileys /health failed (${baileys_fails}/2)" >&2
    if [ "$baileys_fails" -ge 2 ]; then
      echo "[health-monitor] restarting baileys" >&2
      /usr/local/bin/supervisorctl -c "$SUPERVISOR_CONF" restart baileys >/dev/null 2>&1 || true
      baileys_fails=0
    fi
  fi

  if curl -fsS -m 3 "http://127.0.0.1:${FASTAPI_PORT}/api/health" >/dev/null 2>&1; then
    fastapi_fails=0
  else
    fastapi_fails=$((fastapi_fails + 1))
    echo "[health-monitor] FastAPI /api/health failed (${fastapi_fails}/2)" >&2
    if [ "$fastapi_fails" -ge 2 ]; then
      echo "[health-monitor] restarting fastapi" >&2
      /usr/local/bin/supervisorctl -c "$SUPERVISOR_CONF" restart fastapi >/dev/null 2>&1 || true
      fastapi_fails=0
    fi
  fi

  sleep 30
done
