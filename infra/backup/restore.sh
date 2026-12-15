#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# -eq 1 && -f "$1" ]] || { echo "Usage: restore.sh archive.dump.gz" >&2; exit 1; }
# Validate the complete gzip stream before any database mutation.
gzip -t -- "$1"
# Require an explicit existing empty destination; never clean/drop the source.
if [[ -n "${DATABASE_URL:-}" ]]; then
  [[ -n "${RESTORE_DB:-}" ]] || { echo "RESTORE_DB is required and must match the URL database" >&2; exit 1; }
  actual=$(psql --dbname="$DATABASE_URL" --no-password -X -A -t -v ON_ERROR_STOP=1 -c 'SELECT current_database()')
  [[ "$actual" == "$RESTORE_DB" ]] || { echo "Target database mismatch" >&2; exit 1; }
  count=$(psql --dbname="$DATABASE_URL" --no-password -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')")
  [[ "$count" == 0 ]] || { echo "Destination must be empty" >&2; exit 1; }
  gzip -dc -- "$1" | pg_restore --dbname="$DATABASE_URL" --no-password --exit-on-error --single-transaction --no-owner --no-acl
else
  : "${RESTORE_DB:?Explicit RESTORE_DB required}"
  container=${POSTGRES_CONTAINER:-tpn-dev-postgres-1}
  user=${POSTGRES_USER:-tpn}
  count=$(docker exec "$container" psql --no-password -U "$user" -d "$RESTORE_DB" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')")
  [[ "$count" == 0 ]] || { echo "Destination must be empty" >&2; exit 1; }
  gzip -dc -- "$1" | docker exec -i "$container" pg_restore --no-password -U "$user" -d "$RESTORE_DB" --exit-on-error --single-transaction --no-owner --no-acl
fi
printf 'Restored database: %s\n' "$RESTORE_DB"
