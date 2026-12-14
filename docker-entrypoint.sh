#!/bin/sh
set -e

echo "========================================================"
echo "   GAUNG NUSA DATA LAKEHOUSE PLATFORM (PRODUCTION)"
echo "========================================================"

export NODE_ENV=production
export NEXT_TELEMETRY_DISABLED=1

# 1. Menunggu Database PostgreSQL siap & sinkronisasi skema aman (non-destruktif)
echo "[Gaung] Memeriksa kesiapan PostgreSQL database..."
MAX_RETRIES=30
COUNT=0

sync_schema() {
  if [ -d "prisma/migrations" ] && [ "$(ls -A prisma/migrations 2>/dev/null)" ]; then
    npx prisma migrate deploy
  else
    npx prisma db push --skip-generate
  fi
}

until sync_schema; do
  COUNT=$((COUNT + 1))
  if [ "$COUNT" -ge "$MAX_RETRIES" ]; then
    echo "❌ [Gaung ERROR] Gagal terhubung ke database setelah $MAX_RETRIES percobaan."
    echo "Periksa apakah kontainer gaungnusa-db berjalan dan parameter DATABASE_URL benar."
    exit 1
  fi
  echo "⏳ [Gaung] Menunggu database siap... (percobaan $COUNT/$MAX_RETRIES, jeda 2 detik)"
  sleep 2
done

echo "✅ [Gaung] Skema database berhasil disinkronkan!"

# 2. Seeding Data Awal (Tenant & Admin) jika belum ada
echo "[Gaung] Memverifikasi data awal (Admin & Tenant)..."
node prisma/seed.js || echo "⚠️ [Gaung] Seeding data awal selesai."

# 3. Jalankan aplikasi dalam mode Production
echo "🚀 [Gaung] Memulai aplikasi dalam mode PRODUCTION pada port ${PORT:-3000}..."
exec "$@"
