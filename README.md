# GaungNusa — Modern Data Lakehouse Platform

GaungNusa adalah platform Data Lakehouse modern dengan arsitektur Medallion (Bronze, Silver, Gold), didukung Next.js 16 (App Router), DuckDB, Dagster Orchestrator, MinIO Object Storage, dan PostgreSQL.

---

## ⚡ 1-Click Production VPS Deployment (Zero-Error)

Untuk melakukan deployment langsung ke VPS Ubuntu / Debian dalam mode **PRODUCTION** tanpa error:

```bash
# 1. Clone repositori (jika baru pertama kali di VPS)
git clone https://github.com/EkoSuryaHadi/nusagaung.git gaung
cd gaung

# 2. Berikan izin eksekusi dan jalankan deployment script
chmod +x deploy.sh
./deploy.sh
```

### Apa yang dilakukan `deploy.sh` secara otomatis?
1. **OOM Protection**: Mendeteksi RAM VPS dan otomatis membuat Swapfile 2GB jika memori kecil agar proses build tidak pernah crash / terhenti (*Out of Memory*).
2. **Auto Prerequisite**: Memastikan Docker dan Docker Compose plugin terpasang.
3. **Konfigurasi Lingkungan Production**: Menyiapkan `.env` mode `production`, membuat `SESSION_SECRET` acak yang kuat (48-char), dan mengeset port resmi `3006`.
4. **Pencegah CrashLoop Database**: Menjalankan `docker-entrypoint.sh` dengan loop retry otomatis untuk memastikan PostgreSQL siap sebelum migrasi skema dan inisialisasi user.
5. **Inisialisasi Data Otomatis**: Membuat tenant default dan akun administrator utama.
6. **Health Check Verification**: Melakukan polling otomatis hingga status layanan mengembalikan `HTTP 200 OK`.

---

## 🌐 Akses Layanan Production

Setelah deployment selesai:
* **Web Application:** `http://<IP-VPS>:3006`
* **Halaman Login:** `http://<IP-VPS>:3006/login`
  * **Email Admin Awal:** `admin@gaungnusa.com`
  * **Password:** nilai `ADMIN_PASSWORD` di `.env` (dibuat acak oleh `deploy.sh`; ganti setelah login pertama)
* **Dagster Pipeline Orchestrator:** `http://127.0.0.1:3005` (hanya localhost — gunakan SSH tunnel)
* **MinIO Storage Console:** `http://127.0.0.1:9001` (hanya localhost — gunakan SSH tunnel; kredensial `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` di `.env`)
* **PostgreSQL Database:** `127.0.0.1:5433` (hanya localhost; user `gaung`, password `POSTGRES_PASSWORD` di `.env`)

---

## 🔄 Pembaruan Kode (Update Production)

Untuk memperbarui aplikasi saat ada pembaruan di repository:

```bash
git pull origin main
./deploy.sh
```

---

## 🗄️ Migrasi Database (Prisma Migrate)

Skema dikelola lewat migrasi di `prisma/migrations/` — kontainer menjalankan `node scripts/db-migrate.js` saat start (tidak ada lagi `db push --accept-data-loss`).

* **Database baru:** semua migrasi diterapkan otomatis.
* **Database lama (dibuat dengan `db push`):** disinkronkan secara non-destruktif, ditandai sebagai baseline `0_init`, lalu migrasi baru diterapkan. Jika sinkronisasi akan menghapus data, proses berhenti dan memberi instruksi — tidak ada data yang dihapus diam-diam.
* **Mengubah skema:** edit `prisma/schema.prisma`, lalu `npm run db:migrate:dev -- --name <deskripsi>` dan commit folder migrasi yang dihasilkan. CI gagal jika skema berubah tanpa migrasi.
* **Melewati migrasi saat start:** set `SKIP_DB_MIGRATE=true`.

---

## 📥 Alur Data

Panduan jadwal, sinkronisasi inkremental, streaming, Power BI, API data, dan format terbuka ada di [docs/alur_data.md](docs/alur_data.md).

---

## 🛠️ Perintah Pengelolaan (Monitoring & Maintenance)

```bash
# Cek status seluruh kontainer
docker compose ps

# Pantau log aplikasi secara real-time
docker compose logs -f app

# Restart kontainer web app
docker compose restart app

# Hentikan semua kontainer
docker compose down
```
