#!/usr/bin/env bash
# Backup service loop (infra/docker-compose.prod.yml): one backup per day at BACKUP_AT
# (container TZ), retention handled by backup.sh. Connection via PG* env only.
set -uo pipefail
at=${BACKUP_AT:-02:00}
[[ "$at" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || { echo "Invalid BACKUP_AT (HH:MM)" >&2; exit 1; }
echo "Backup scheduler started: daily at $at ($(date +%Z)), retention ${RETENTION_DAYS:-14} days"
while true; do
  now=$(date +%s)
  next=$(date -d "today $at" +%s)
  (( next > now )) || next=$(date -d "tomorrow $at" +%s)
  sleep $(( next - now ))
  bash /backup/backup.sh || echo "Backup FAILED at $(date -Is)" >&2
done
