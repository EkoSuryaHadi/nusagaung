#!/usr/bin/env bash
# ==============================================================================
# GaungNusa Data Lakehouse Platform - 1-Click Production VPS Deployment Script
# ==============================================================================
# Usage:
#   chmod +x deploy.sh
#   ./deploy.sh
# ==============================================================================

set -euo pipefail

# ANSI Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

echo -e "${CYAN}${BOLD}"
echo "======================================================================"
echo "    GAUNG NUSA - AUTOMATED PRODUCTION VPS DEPLOYMENT & HEALTH CHECK"
echo "======================================================================"
echo -e "${NC}"

# 1. Determine Public IP
SERVER_IP=$(curl -s -4 https://ifconfig.me 2>/dev/null || curl -s -4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
echo -e "${BLUE}ℹ Target Host IP: ${BOLD}${SERVER_IP}${NC}"

# 2. Check & Configure Swap (Pencegah OOM Memory Error saat Build)
echo -e "\n${YELLOW}▶ [1/6] Memeriksa Kapasitas RAM & Swap Memori VPS...${NC}"
TOTAL_RAM_MB=$(free -m | awk '/^Mem:/{print $2}')
TOTAL_SWAP_MB=$(free -m | awk '/^Swap:/{print $2}')

echo "  Total RAM  : ${TOTAL_RAM_MB} MB"
echo "  Total Swap : ${TOTAL_SWAP_MB} MB"

if [ "$TOTAL_SWAP_MB" -lt 1000 ] && [ "$TOTAL_RAM_MB" -lt 4000 ]; then
  echo -e "${YELLOW}  ⚠️  RAM di bawah 4GB dan Swap belum memadai. Menyiapkan Swapfile 2GB agar build tidak OOM...${NC}"
  if [ -f /swapfile ]; then
    echo "  Swapfile sudah ada, mengaktifkan swap..."
    sudo swapon /swapfile 2>/dev/null || true
  else
    echo "  Membuat /swapfile 2GB..."
    sudo fallocate -l 2G /swapfile 2>/dev/null || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    if ! grep -q "/swapfile" /etc/fstab; then
      echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
    fi
  fi
  echo -e "${GREEN}  ✓ Swap 2GB berhasil diaktifkan!${NC}"
else
  echo -e "${GREEN}  ✓ Kapasitas memori memadai untuk proses build production.${NC}"
fi

# 3. Check Docker & Docker Compose
echo -e "\n${YELLOW}▶ [2/6] Memeriksa Instalasi Docker & Docker Compose...${NC}"
if ! command -v docker &> /dev/null; then
  echo -e "${YELLOW}  Docker belum terpasang. Menginstall Docker CE resmi...${NC}"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" 2>/dev/null || true
  echo -e "${GREEN}  ✓ Docker berhasil diinstall!${NC}"
else
  echo -e "${GREEN}  ✓ Docker terdeteksi: $(docker --version)${NC}"
fi

DOCKER_COMPOSE_CMD=""
if docker compose version &> /dev/null; then
  DOCKER_COMPOSE_CMD="docker compose"
elif command -v docker-compose &> /dev/null; then
  DOCKER_COMPOSE_CMD="docker-compose"
else
  echo -e "${YELLOW}  Docker Compose plugin belum terpasang. Menginstall docker-compose-plugin...${NC}"
  sudo apt-get update -y && sudo apt-get install -y docker-compose-plugin
  DOCKER_COMPOSE_CMD="docker compose"
fi
echo -e "${GREEN}  ✓ Docker Compose siap: $($DOCKER_COMPOSE_CMD version)${NC}"

# 4. Configure Production Environment (.env)
echo -e "\n${YELLOW}▶ [3/6] Menyiapkan Konfigurasi Lingkungan Production (.env)...${NC}"
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    echo "  Menyalin .env dari .env.example..."
    cp .env.example .env
  else
    echo "  Membuat file .env baru..."
    touch .env
  fi
fi

# Ensure NODE_ENV=production
if grep -q "^NODE_ENV=" .env; then
  sed -i 's/^NODE_ENV=.*/NODE_ENV=production/' .env
else
  echo "NODE_ENV=production" >> .env
fi

# Ensure PORT=3006
if grep -q "^PORT=" .env; then
  sed -i 's/^PORT=.*/PORT=3006/' .env
else
  echo "PORT=3006" >> .env
fi

# Ensure strong SESSION_SECRET
RANDOM_SECRET=$(head -c 32 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 48)
if grep -q "^SESSION_SECRET=" .env; then
  CURRENT_SECRET=$(grep "^SESSION_SECRET=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'")
  if [ ${#CURRENT_SECRET} -lt 32 ] || [ "$CURRENT_SECRET" = "generate-a-strong-random-secret-at-least-32-chars" ]; then
    sed -i "s|^SESSION_SECRET=.*|SESSION_SECRET=\"${RANDOM_SECRET}\"|" .env
    echo "  Generated strong 48-char SESSION_SECRET."
  fi
else
  echo "SESSION_SECRET=\"${RANDOM_SECRET}\"" >> .env
fi

# Generate every other secret once; never fall back to a publicly known default.
rand_str() { head -c 64 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c "$1"; }
env_get() { grep "^$1=" .env | head -1 | cut -d'=' -f2- | tr -d '"' | tr -d "'"; }
ensure_secret() {
  local key="$1" value="$2"
  if [ -z "$(env_get "$key")" ]; then
    echo "${key}=\"${value}\"" >> .env
    echo "  Generated ${key}."
  fi
}

# Existing installs must supply the password their Postgres volume already uses;
# a new random one would break the connection. Fresh installs get a random one.
if [ -z "$(env_get POSTGRES_PASSWORD)" ]; then
  if docker volume ls -q 2>/dev/null | grep -q 'postgres_data$'; then
    echo -e "${YELLOW}  ⚠️  Volume Postgres lama terdeteksi, tetapi POSTGRES_PASSWORD belum ada di .env.${NC}"
    echo -e "${YELLOW}     Tambahkan POSTGRES_PASSWORD=\"<password database saat ini>\" ke .env, lalu jalankan ulang.${NC}"
    echo -e "${YELLOW}     Untuk menggantinya: ALTER USER gaung PASSWORD '<baru>'; lalu perbarui .env.${NC}"
    exit 1
  else
    ensure_secret POSTGRES_PASSWORD "$(rand_str 32)"
  fi
fi
ensure_secret MINIO_ACCESS_KEY "gaung$(rand_str 10)"
ensure_secret MINIO_SECRET_KEY "$(rand_str 40)"
ensure_secret GRAFANA_ADMIN_PASSWORD "$(rand_str 24)"
ensure_secret ADMIN_PASSWORD "$(rand_str 20)"
ensure_secret AI_DB_PASSWORD "$(rand_str 32)"

echo -e "${GREEN}  ✓ File .env terkonfigurasi untuk mode PRODUCTION.${NC}"

# 5. Prepare Required Directories
echo -e "\n${YELLOW}▶ [4/6] Menyiapkan Direktori & Data Persistence...${NC}"
mkdir -p uploads dagster_pipeline/dagster_home
chmod -R 755 uploads
echo -e "${GREEN}  ✓ Direktori uploads/ dan dagster_home/ siap.${NC}"

# 6. Build & Launch Docker Containers
echo -e "\n${YELLOW}▶ [5/6] Membangun dan Menjalankan Kontainer Production...${NC}"
if docker image inspect gaung_app:latest >/dev/null 2>&1; then
  echo "  Menyimpan snapshot gaung_app:previous untuk rollback cepat..."
  docker tag gaung_app:latest gaung_app:previous
  git rev-parse --short HEAD > .previous_deploy_sha 2>/dev/null || true
fi

echo "  Menjalankan $DOCKER_COMPOSE_CMD build & up..."
$DOCKER_COMPOSE_CMD pull --ignore-pull-failures postgres minio redis 2>/dev/null || true

if [ "$DOCKER_COMPOSE_CMD" = "docker-compose" ]; then
  # docker-compose v1 crashes with KeyError: 'ContainerConfig' on Docker 26+ when recreating containers.
  docker build -t gaung_app .
  STALE_APP=$(docker ps -a --format '{{.Names}}' | grep -E '(^|_)gaungnusa-app$' || true)
  if [ -n "$STALE_APP" ]; then
    echo "$STALE_APP" | xargs -r docker rm -f >/dev/null
  fi
  $DOCKER_COMPOSE_CMD up -d --no-deps app
  $DOCKER_COMPOSE_CMD up -d
else
  $DOCKER_COMPOSE_CMD up -d --build
fi

echo -e "${GREEN}  ✓ Kontainer berhasil dijalankan!${NC}"

# 7. Health Check Verification
echo -e "\n${YELLOW}▶ [6/6] Memverifikasi Kesiapan Layanan (Health Check)...${NC}"
echo -n "  Menunggu aplikasi Gaung aktif di port 3006"

MAX_WAIT=30
WAIT_COUNT=0
IS_READY=0

while [ $WAIT_COUNT -lt $MAX_WAIT ]; do
  WAIT_COUNT=$((WAIT_COUNT + 1))
  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3006/login 2>/dev/null || echo "000")
  if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "307" ] || [ "$HTTP_CODE" = "302" ]; then
    IS_READY=1
    break
  fi
  echo -n "."
  sleep 2
done

echo ""

if [ $IS_READY -eq 1 ]; then
  echo -e "${GREEN}${BOLD}  ✓ APLIKASI SUKSES AKTIF! (HTTP $HTTP_CODE)${NC}"
else
  echo -e "${RED}  ⚠️  Aplikasi membutuhkan waktu lebih lama untuk inisialisasi.${NC}"
  echo -e "${YELLOW}  Silakan periksa log aplikasi dengan perintah: $DOCKER_COMPOSE_CMD logs -f app${NC}"
fi

# Summary Dashboard
echo -e "\n${CYAN}${BOLD}"
echo "======================================================================"
echo "          🎉 DEPLOYMENT PRODUCTION SELESAI DENGAN SUKSES! 🎉          "
echo "======================================================================"
echo -e "${NC}"
echo -e "  ${BOLD}Aplikasi Gaung (Web):${NC}       ${CYAN}http://${SERVER_IP}:3006${NC}"
echo -e "  ${BOLD}Halaman Login:${NC}              ${CYAN}http://${SERVER_IP}:3006/login${NC}"
echo -e "  ${BOLD}Akun Administrator Awal:${NC}"
echo -e "    • Email    : ${BOLD}admin@gaungnusa.com${NC}"
echo -e "    • Password : ada di ${BOLD}ADMIN_PASSWORD${NC} pada file .env (hanya berlaku saat akun dibuat; ganti setelah login)"
echo -e "  ${BOLD}Dagster Pipeline:${NC}           ${CYAN}http://127.0.0.1:3005${NC} (hanya localhost; akses via SSH tunnel)"
echo -e "  ${BOLD}MinIO Console (S3):${NC}         ${CYAN}http://127.0.0.1:9001${NC} (hanya localhost; akses via SSH tunnel. Kredensial: MINIO_ACCESS_KEY/MINIO_SECRET_KEY di .env)"
echo -e "  ${BOLD}PostgreSQL Port:${NC}            ${CYAN}127.0.0.1:5433${NC} (hanya localhost)"
echo ""
echo -e "  ${BOLD}Perintah Pengelolaan Berguna:${NC}"
echo -e "    • Cek Status Kontainer : ${PURPLE}$DOCKER_COMPOSE_CMD ps${NC}"
echo -e "    • Lihat Log Aplikasi   : ${PURPLE}$DOCKER_COMPOSE_CMD logs -f app${NC}"
echo -e "    • Restart Aplikasi     : ${PURPLE}$DOCKER_COMPOSE_CMD restart app${NC}"
echo -e "    • Update Kode & Rebuild: ${PURPLE}git pull origin main && ./deploy.sh${NC}"
echo -e "    • Rollback Cepat (<60s): ${PURPLE}./scripts/vps-rollback.sh${NC}"
echo -e "${CYAN}======================================================================${NC}\n"
