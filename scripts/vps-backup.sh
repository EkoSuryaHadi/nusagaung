#!/usr/bin/env bash
# ==============================================================================
# GaungNusa Automated Production Backup (PostgreSQL + MinIO + .env)
# ==============================================================================
# Creates timestamped, checksummed backups on the VPS and prunes old snapshots
# beyond RETENTION_DAYS (default: 7).
#
# Usage:
#   ./scripts/vps-backup.sh
#   RETENTION_DAYS=14 BACKUP_ROOT=/mnt/backups/gaung ./scripts/vps-backup.sh
#
# Suggested daily cron (02:00 WIB):
#   0 2 * * * /root/gaung/scripts/vps-backup.sh >> /var/log/gaung-backup.log 2>&1
#
# Quick Restore Reference:
#   # PostgreSQL:
#   gunzip -c <backup_dir>/postgres.sql.gz | docker exec -i gaungnusa-db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
#   # MinIO data:
#   docker run --rm -v gaung_minio_data:/data -v <backup_dir>:/backup alpine tar xzf /backup/minio-data.tar.gz -C /data
# ==============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/root/gaung}"
BACKUP_ROOT="${BACKUP_ROOT:-/root/backups/gaung}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
DB_CONTAINER="${DB_CONTAINER:-gaungnusa-db}"
MINIO_CONTAINER="${MINIO_CONTAINER:-gaungnusa-minio}"

STAMP="$(date +%Y-%m-%d_%H%M%S)"
TARGET_DIR="${BACKUP_ROOT}/${STAMP}"

mkdir -p "${TARGET_DIR}"
chmod 700 "${BACKUP_ROOT}" "${TARGET_DIR}"

# Read Postgres settings safely from .env if present
env_get() {
  local key="$1" default="$2"
  if [ -f "${APP_DIR}/.env" ]; then
    local val
    val="$(grep "^${key}=" "${APP_DIR}/.env" | head -n 1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"
    if [ -n "$val" ]; then
      echo "$val"
      return
    fi
  fi
  echo "$default"
}

PG_USER="$(env_get POSTGRES_USER gaung)"
PG_DB="$(env_get POSTGRES_DB gaungnusa)"

echo "[$(date -Iseconds)] Starting GaungNusa backup -> ${TARGET_DIR}"

# 1. PostgreSQL compressed logical dump
echo "  [1/3] Dumping PostgreSQL (${DB_CONTAINER}/${PG_DB})..."
docker exec "${DB_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" --no-owner --no-acl | gzip -9 > "${TARGET_DIR}/postgres.sql.gz"

# 2. MinIO object data archive (reads mounted /data host path directly; works even when minio image lacks tar)
echo "  [2/3] Archiving MinIO data (${MINIO_CONTAINER}:/data)..."
MINIO_DATA_SRC="$(docker inspect "${MINIO_CONTAINER}" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' 2>/dev/null || true)"
if [ -n "${MINIO_DATA_SRC}" ] && [ -d "${MINIO_DATA_SRC}" ]; then
  tar czf "${TARGET_DIR}/minio-data.tar.gz" -C "${MINIO_DATA_SRC}" .
else
  echo "  [WARN] Could not resolve host mount for ${MINIO_CONTAINER}:/data; skipping MinIO archive." >&2
fi

# 3. Backup .env with strict permissions
if [ -f "${APP_DIR}/.env" ]; then
  echo "  [3/3] Backing up .env (chmod 600)..."
  cp "${APP_DIR}/.env" "${TARGET_DIR}/env.backup"
  chmod 600 "${TARGET_DIR}/env.backup"
else
  echo "  [3/3] No .env found at ${APP_DIR}/.env; skipped."
fi

# Integrity checksums
(cd "${TARGET_DIR}" && sha256sum * > SHA256SUMS)

# Prune backups older than RETENTION_DAYS
echo "  Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_ROOT}..."
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +

TOTAL_SIZE="$(du -sh "${TARGET_DIR}" | awk '{print $1}')"
echo "[$(date -Iseconds)] Backup complete: ${TARGET_DIR} (${TOTAL_SIZE})"
