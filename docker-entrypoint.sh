#!/bin/sh
set -e

echo "========================================================"
echo "   GAUNG NUSA DATA LAKEHOUSE PLATFORM (PRODUCTION)"
echo "========================================================"

export NODE_ENV=production
export NEXT_TELEMETRY_DISABLED=1

# 1. Migrasi database (menunggu PostgreSQL, lalu `prisma migrate deploy`).
#    Database lama hasil `db push` otomatis di-baseline. Tidak ada lagi db push yang bisa menghapus data.
echo "[Gaung] Menjalankan migrasi database..."
node scripts/db-migrate.js
echo "✅ [Gaung] Skema database sinkron!"

# 2. Seeding Data Awal (Tenant & Admin) jika belum ada
echo "[Gaung] Memverifikasi data awal (Admin & Tenant)..."
node prisma/seed.js || echo "⚠️ [Gaung] Seeding data awal selesai."

# Role SELECT-only untuk query AI. Jika gagal, hanya fitur query AI yang tidak berjalan.
node scripts/ensure-ai-role.js || echo "⚠️ [Gaung] Role AI belum siap; Tanya Data dan Copilot tidak bisa membaca data."

# 3. Jalankan aplikasi dalam mode Production
echo "🚀 [Gaung] Memulai aplikasi dalam mode PRODUCTION pada port ${PORT:-3000}..."
exec "$@"
