#!/usr/bin/env bash
# ==============================================================================
# GaungNusa Fast VPS Deploy via GHCR (Prebuilt Docker Image)
# ==============================================================================
# Pulls the prebuilt image from GitHub Container Registry instead of compiling
# Next.js on the VPS (~30-60s deploy vs ~15 min local build), while preserving
# the gaung_app:previous rollback snapshot for scripts/vps-rollback.sh.
#
# Usage:
#   ./scripts/vps-deploy-ghcr.sh                     # pulls :latest
#   ./scripts/vps-deploy-ghcr.sh sha-615ac2d         # pulls specific tag
#   GHCR_IMAGE=ghcr.io/owner/repo ./scripts/vps-deploy-ghcr.sh
# ==============================================================================

set -euo pipefail

TAG="${1:-latest}"
GHCR_IMAGE="${GHCR_IMAGE:-ghcr.io/ekosuryahadi/nusagaung}"
FULL_REF="${GHCR_IMAGE}:${TAG}"

DOCKER_COMPOSE_CMD="docker-compose"
if docker compose version >/dev/null 2>&1; then
  DOCKER_COMPOSE_CMD="docker compose"
fi

echo "==> [1/4] Arming rollback snapshot (gaung_app:previous)..."
if docker image inspect gaung_app:latest >/dev/null 2>&1; then
  docker tag gaung_app:latest gaung_app:previous
  git rev-parse --short HEAD > .previous_deploy_sha 2>/dev/null || true
  echo "    Snapshot saved: gaung_app:previous ($(cat .previous_deploy_sha 2>/dev/null || echo unknown))"
else
  echo "    No existing gaung_app:latest found; skipping snapshot."
fi

echo "==> [2/4] Pulling prebuilt image: ${FULL_REF}"
docker pull "${FULL_REF}"
docker tag "${FULL_REF}" gaung_app:latest

echo "==> [3/4] Replacing gaungnusa-app container..."
if [ "$DOCKER_COMPOSE_CMD" = "docker-compose" ]; then
  # docker-compose v1 crashes with KeyError: 'ContainerConfig' on Docker 26+ when recreating containers.
  STALE_APP=$(docker ps -a --format '{{.Names}}' | grep -E '(^|_)gaungnusa-app$' || true)
  if [ -n "$STALE_APP" ]; then
    echo "$STALE_APP" | xargs -r docker rm -f >/dev/null
  fi
fi
$DOCKER_COMPOSE_CMD up -d --no-deps app

echo "==> [4/4] Verifying health endpoint..."
READY=0
for i in $(seq 1 20); do
  CODE=$(curl -sS -o /dev/null -w "%{http_code}" http://127.0.0.1:3006/api/health 2>/dev/null || echo "000")
  if [ "$CODE" = "200" ]; then
    READY=1
    break
  fi
  sleep 2
done

if [ "$READY" -eq 1 ]; then
  echo "OK: gaungnusa-app is healthy on ${FULL_REF}"
  curl -sS http://127.0.0.1:3006/api/health; echo ""
else
  echo "ERROR: /api/health did not return 200 within 40s. Run './scripts/vps-rollback.sh' to revert." >&2
  exit 1
fi
