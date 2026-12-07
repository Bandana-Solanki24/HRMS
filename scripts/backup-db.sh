#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL must be set"
  exit 1
fi

pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges > "$BACKUP_DIR/softrica_hrms_${TIMESTAMP}.dump"
echo "Backup written to $BACKUP_DIR/softrica_hrms_${TIMESTAMP}.dump"
