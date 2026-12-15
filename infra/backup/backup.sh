#!/usr/bin/env bash
set -euo pipefail
umask 077
# shellcheck source=pgenv.sh
. "$(dirname -- "${BASH_SOURCE[0]}")/pgenv.sh"
BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION_DAYS=${RETENTION_DAYS:-14}
[[ "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]] || { echo "Invalid RETENTION_DAYS" >&2; exit 1; }
mkdir -p -- "$BACKUP_DIR"
file="$BACKUP_DIR/tpn_$(date -u +%Y%m%dT%H%M%SZ)_$$.dump.gz"
trap 'rm -f -- "$file.partial"; tpn_cleanup_pgenv' EXIT
if tpn_direct_mode; then
  tpn_prepare_pgenv
  # Connection comes from PG* env / PGPASSFILE only.
  pg_dump --no-password --format=custom --no-owner --no-acl | gzip > "$file.partial"
else
  docker exec "${POSTGRES_CONTAINER:-tpn-dev-postgres-1}" pg_dump --no-password -U "${POSTGRES_USER:-tpn}" -d "${POSTGRES_DB:-tpn}" --format=custom --no-owner --no-acl | gzip > "$file.partial"
fi
mv -- "$file.partial" "$file"
# Only this script's completed archives are eligible for retention.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'tpn_*.dump.gz' -mmin "+$((RETENTION_DAYS * 1440))" -delete
printf 'Backup created: %s\n' "$file"
