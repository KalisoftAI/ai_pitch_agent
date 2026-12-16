#!/bin/sh
# Process health monitor for the single-container Cloud Run service.
# supervisord already restarts crashed processes (autorestart=true); this adds
# liveness checks for hung processes. It is deliberately tolerant: Cloud SQL
# startup takes ~15s and a single uvicorn worker can be busy for a few seconds,
# so transient curl timeouts must NOT trigger restarts (restarting a healthy
# process caused 502 windows on earlier revisions).
set -u

BAILEYS_PORT="${BAILEYS_PORT:-3001}"
FASTAPI_PORT="${FASTAPI_PORT:-8000}"
SUPERVISOR_CONF="/app/supervisord.conf"
PROBE_TIMEOUT=10          # generous: /api/health may wait behind another request
FAIL_LIMIT=5              # 5 consecutive failures x 30s = 2.5 min of real outage
GRACE_AFTER_RESTART=120    # let the restarted process fully come up before probing again
API_KEY="${BAILEYS_API_KEY:-}"
# TrustedHostMiddleware rejects "Host: 127.0.0.1:8000" in production; use the
# public origin that is already present in ALLOWED_HOSTS.
HEALTH_HOST="$(printf '%s' "${FRONTEND_URL:-http://localhost}" | sed -E 's#^https?://##; s#/$##')"

# Give baileys (10), fastapi (20), nginx (30) and Cloud SQL startup time to settle.
sleep 90
baileys_fails=0
fastapi_fails=0

while true; do
  restarted=0

  if [ -n "$API_KEY" ]; then
    baileys_ok=$(curl -fsS -m "$PROBE_TIMEOUT" -H "x-api-key: ${API_KEY}" "http://127.0.0.1:${BAILEYS_PORT}/health" >/dev/null 2>&1; echo $?)
  else
    baileys_ok=$(curl -fsS -m "$PROBE_TIMEOUT" "http://127.0.0.1:${BAILEYS_PORT}/health" >/dev/null 2>&1; echo $?)
  fi
  if [ "$baileys_ok" = "0" ]; then
    baileys_fails=0
  else
    baileys_fails=$((baileys_fails + 1))
    echo "[health-monitor] Baileys /health failed (${baileys_fails}/${FAIL_LIMIT})" >&2
    if [ "$baileys_fails" -ge "$FAIL_LIMIT" ] && [ "$restarted" -eq 0 ]; then
      echo "[health-monitor] restarting baileys after sustained failure" >&2
      /usr/local/bin/supervisorctl -c "$SUPERVISOR_CONF" restart baileys >/dev/null 2>&1 || true
      baileys_fails=0
      restarted=1
      sleep "$GRACE_AFTER_RESTART"
      continue
    fi
  fi

  if curl -fsS -m "$PROBE_TIMEOUT" -H "Host: ${HEALTH_HOST}" "http://127.0.0.1:${FASTAPI_PORT}/api/health" >/dev/null 2>&1; then
    fastapi_fails=0
  else
    fastapi_fails=$((fastapi_fails + 1))
    echo "[health-monitor] FastAPI /api/health failed (${fastapi_fails}/${FAIL_LIMIT})" >&2
    if [ "$fastapi_fails" -ge "$FAIL_LIMIT" ] && [ "$restarted" -eq 0 ]; then
      echo "[health-monitor] restarting fastapi after sustained failure" >&2
      /usr/local/bin/supervisorctl -c "$SUPERVISOR_CONF" restart fastapi >/dev/null 2>&1 || true
      fastapi_fails=0
      restarted=1
      sleep "$GRACE_AFTER_RESTART"
      continue
    fi
  fi

  sleep 30
done
