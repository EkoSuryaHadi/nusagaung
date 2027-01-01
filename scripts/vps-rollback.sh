#!/usr/bin/env bash
# ==============================================================================
# GaungNusa - Instant <60s Production VPS Rollback Script
# ==============================================================================
# Usage:
#   chmod +x scripts/vps-rollback.sh
#   ./scripts/vps-rollback.sh
# ==============================================================================

set -euo pipefail

START_TS=$(date +%s)

if docker compose version >/dev/null 2>&1; then
  DOCKER_COMPOSE_CMD="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  DOCKER_COMPOSE_CMD="docker-compose"
else
  echo "ERROR: Docker Compose tidak ditemukan." >&2
  exit 1
fi

if ! docker image inspect gaung_app:previous >/dev/null 2>&1; then
  echo "ERROR: Snapshot image 'gaung_app:previous' tidak ditemukan. Tidak bisa rollback otomatis." >&2
  exit 1
fi

if docker image inspect gaung_app:latest >/dev/null 2>&1; then
  FAILED_TAG="gaung_app:failed-$(date +%Y%m%d-%H%M%S)"
  docker tag gaung_app:latest "$FAILED_TAG" 2>/dev/null || true
  echo "[Rollback] Image bermasalah ditandai sebagai $FAILED_TAG"
fi

echo "[Rollback] Mengembalikan gaung_app:previous -> gaung_app:latest..."
docker tag gaung_app:previous gaung_app:latest

# Hapus kontainer lama beserta sisa rename docker-compose v1 agar bebas bug ContainerConfig
STALE_CONTAINERS=$(docker ps -a --format '{{.Names}}' | grep -E '(^|_)gaungnusa-app$' || true)
if [ -n "$STALE_CONTAINERS" ]; then
  echo "[Rollback] Menghapus kontainer lama: $STALE_CONTAINERS"
  echo "$STALE_CONTAINERS" | xargs -r docker rm -f >/dev/null
fi

echo "[Rollback] Menyalakan ulang layanan app tanpa rebuild..."
$DOCKER_COMPOSE_CMD up -d --no-deps app

TARGET_PORT="${PORT:-3006}"
echo -n "[Rollback] Memeriksa kesehatan aplikasi di port ${TARGET_PORT}"

IS_READY=0
HTTP_CODE="000"
for _ in $(seq 1 30); do
  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${TARGET_PORT}/api/health" 2>/dev/null || echo "000")
  if [ "$HTTP_CODE" = "200" ]; then
    IS_READY=1
    break
  fi
  LOGIN_CODE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${TARGET_PORT}/login" 2>/dev/null || echo "000")
  if [ "$LOGIN_CODE" = "200" ] || [ "$LOGIN_CODE" = "302" ] || [ "$LOGIN_CODE" = "307" ]; then
    HTTP_CODE="$LOGIN_CODE"
    IS_READY=1
    break
  fi
  echo -n "."
  sleep 1
done

echo ""
END_TS=$(date +%s)
ELAPSED=$((END_TS - START_TS))

PREV_SHA=""
if [ -f .previous_deploy_sha ]; then
  PREV_SHA=$(cat .previous_deploy_sha 2>/dev/null || true)
fi

if [ "$IS_READY" -eq 1 ]; then
  echo "[Rollback] SUKSES dalam ${ELAPSED}s (HTTP ${HTTP_CODE})${PREV_SHA:+ · SHA: ${PREV_SHA}}"
  exit 0
else
  echo "[Rollback] PERINGATAN: Aplikasi belum merespons 200 setelah ${ELAPSED}s (HTTP ${HTTP_CODE}). Cek: $DOCKER_COMPOSE_CMD logs -f app" >&2
  exit 1
fi
