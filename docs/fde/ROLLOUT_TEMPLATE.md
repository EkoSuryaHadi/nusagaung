# ROLLOUT — Rencana Rilis & Runbook Insiden: `<VERSI / PR>`

- **Target Lingkungan**: VPS Production `206.237.98.72` (`https://jalindata.com`)
- **Commit Target**: `<git SHA>` · **Commit Sebelumnya**: `<previous SHA>`
- **SLA Rollback**: `< 5 menit` (target `< 60 detik` lewat `./scripts/vps-rollback.sh`)

---

## 1. Gerbang Pra-Deploy (*Pre-Deploy Gate*)

- [ ] Seluruh job wajib CI hijau (`TypeScript, Lint & Vitest`, `Prisma migrations`, `Python 3.11 ETL Worker Suite`, `Data path on a real database`).
- [ ] Perubahan skema database (jika ada) bersifat aditif dan aman untuk migrasi otomatis `prisma migrate deploy` saat container menyala.
- [ ] Snapshot image sebelumnya siap (`gaung_app:previous` tersedia di VPS — otomatis dibuat oleh `./deploy.sh`).

---

## 2. Kill Switch Fitur (`.env` di VPS)

Jika salah satu komponen bermasalah di produksi tanpa perlu rollback penuh, matikan lewat `.env` lalu `docker-compose up -d --no-deps app`:

| Variabel | Default | Efek Jika `false` |
| :--- | :--- | :--- |
| `AI_ENABLE_VIZ` | `true` | Fitur AI Generate/Recommend dashboard langsung memakai rule engine lokal |
| `AI_ENABLE_ANALYST` | `true` | Auto-analyst tidak memanggil LLM (tetap menghasilkan tabel Gold & label aturan) |
| `AI_ENABLE_AGENT` | `true` | Copilot & Tanya Data LLM dinonaktifkan (Tanya Data fallback ke parser semantik lokal) |
| `SCHEDULER_ENABLED` | `true` | Mematikan jadwal sinkronisasi & pipeline otomatis di instance ini |

---

## 3. Sinyal Pemantauan Pasca-Deploy

Periksa 5 sinyal berikut segera setelah deploy dan 15 menit pertama:

1. **Health Endpoint**: `curl -fsS http://127.0.0.1:3006/api/health` → `HTTP 200` (`postgres`, `duckdb`, `system` semua `UP`).
2. **Halaman Publik**: `https://jalindata.com/` dan `https://jalindata.com/login` → `HTTP 200`.
3. **Status Kontainer**: `docker ps` → `gaungnusa-app` berstatus `healthy` (bukan restart loop).
4. **Rasio Error AI (`429`/`502`/timeout)**: Cek `docker logs --tail 100 gaungnusa-app` untuk lonjakan error LLM atau fallback tak terduga.
5. **Antrean Job ETL**: Pastikan `[JobQueue]` tidak menumpuk atau macet di `PENDING`.

---

## 4. Prosedur Rollback `< 60 Detik`

Jalankan satu baris berikut di VPS (`/root/gaung`):

```bash
./scripts/vps-rollback.sh
```

Skrip ini otomatis menandai image bermasalah (`gaung_app:failed-<timestamp>`), mengembalikan `gaung_app:previous` menjadi `gaung_app:latest`, mengganti kontainer tanpa rebuild, dan memverifikasi `/api/health` hingga `HTTP 200`.

> **Dry-run terakhir**: `<YYYY-MM-DD>` · Waktu revert: `<XX detik>` · Oleh: `<Nama>`
