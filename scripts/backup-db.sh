#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL Backup Script for StrataVault
# Usage: DATABASE_ADMIN_URL=... ./scripts/backup-db.sh [output_dir]

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

if [[ -z "${DATABASE_ADMIN_URL:-}" ]]; then
  echo "ERROR: DATABASE_ADMIN_URL must be set." >&2
  exit 1
fi

OUT_FILE="${BACKUP_DIR}/stratavault_${TIMESTAMP}.sql.gz"
pg_dump "$DATABASE_ADMIN_URL" --no-owner --no-privileges | gzip -9 > "$OUT_FILE"
chmod 600 "$OUT_FILE"

echo "[backup] Created compressed database backup: $OUT_FILE"
