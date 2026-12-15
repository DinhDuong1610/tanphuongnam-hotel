#!/bin/sh
# Applies pending Prisma migrations, then starts the given command (default: the API).
set -eu
if [ "${MIGRATE_ON_START:-true}" = "true" ]; then
  echo "Applying database migrations (prisma migrate deploy)..."
  (cd /app/apps/api && /app/node_modules/.bin/prisma migrate deploy)
fi
exec "$@"
