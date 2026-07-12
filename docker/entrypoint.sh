#!/usr/bin/env bash
# docker/entrypoint.sh
set -euo pipefail

mkdir -p /data/media

# Generate and persist an auth secret on first boot so sessions/credentials
# survive restarts without the operator editing any config.
SECRET_FILE=/data/.secret
if [ -z "${BETTER_AUTH_SECRET:-}" ]; then
  if [ ! -f "$SECRET_FILE" ]; then
    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > "$SECRET_FILE"
    chmod 600 "$SECRET_FILE"
    echo "[bool] generated a new BETTER_AUTH_SECRET at $SECRET_FILE"
  fi
  export BETTER_AUTH_SECRET="$(cat "$SECRET_FILE")"
fi

# Default the public URL to the local port if the operator didn't set one.
export BETTER_AUTH_URL="${BETTER_AUTH_URL:-http://localhost:${PORT:-3030}}"

echo "[bool] starting on ${HOST:-0.0.0.0}:${PORT:-3030} (db: ${BOOL_DB})"
cd /app
exec pnpm --filter @bool/server start
