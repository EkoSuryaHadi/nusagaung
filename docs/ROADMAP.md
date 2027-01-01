# Roadmap & Rencana Fase Pengembangan GaungNusa (`jalindata.com`)

Dokumen ini menyusun peta jalan pengembangan **GaungNusa Data Lakehouse** berdasarkan kondisi kode dan infrastruktur produksi saat ini, selaras dengan [ADR-0001 Arsitektur Modular AI](adr/0001-modular-ai-architecture.md) dan standar [FDE Playbook](fde/README.md).

---

## 1. Baseline Saat Ini (Sudah Live di Produksi)

Pondasi utama sudah terbangun dan berjalan stabil di `https://jalindata.com` (VPS 4 vCPU, 8 GB RAM):

- **Data Lakehouse (Medallion Architecture)**: Ingestion CSV/Excel/DB → Bronze → Silver → Gold dengan DuckDB + PostgreSQL + MinIO + Python ETL Worker (`openpyxl`, `xlrd`, `pandas`, dll.).
- **UX User Awam (1-Click Flow)**:
  - Upload Excel/CSV 1-klik dengan *auto-preview*, pemilih multi-sheet, dan *auto-build dashboard* (PR #17).
  - **Lakehouse → Dashboard 1-Click Bridge**: dari tabel mana saja di `/lakehouse` atau `/lakehouse/[layer]/[table]` langsung 1-klik **Buat Dashboard Otomatis** atau **Buka di Builder** dengan tabel otomatis terpilih (PR #23).
- **Arsitektur AI Modular (Fase 0 Selesai)**:
  - Seluruh modul AI terpisah rapi di `lib/ai/{gateway,guard,viz,analyst,agent}/` dengan batas impor dijaga ESLint (PR #22).
  - Satu pintu gateway (`callChatCompletion`), *Two-Tier Privacy Contract* (`metadata_only` vs `governed_readonly_sql`), pencatatan token per tenant, dan *kill switch* per fitur (`AI_ENABLE_VIZ`, `AI_ENABLE_ANALYST`, `AI_ENABLE_AGENT`).
- **Reliabilitas & Operasional**:
  - Scheduler, akses BI, CI/CD GitHub Actions (TS, Lint, Vitest, Prisma, Python ETL, Data Path, GitGuardian), dan mekanisme *rollback snapshot* (`gaung_app:previous` + `scripts/vps-rollback.sh`).

---

## 2. Rencana Pengembangan Per Fase

### Fase 1 — Stabilisasi Operasional, BI Polish & Deploy Cepat (Minggu 1–3)
**Tujuan:** Membuat produk benar-benar nyaman dipakai user awam dan siap untuk klien/pilot pertama tanpa menambah beban VPS.

- **Infrastruktur Quick-Win**: Pindah `docker build` ke **GitHub Actions → GHCR** (`ghcr.io/ekosuryahadi/nusagaung`) + skrip `scripts/vps-deploy-ghcr.sh` sehingga VPS cukup `docker pull` (< 1 menit, bukan ~15 menit build di disk `ploop`) + backup otomatis PostgreSQL & MinIO harian.
- **Kontrol & Observabilitas AI**: API `GET /api/admin/ai-status` dan panel **AI Gateway & Pemakaian Token** di `/settings` (menampilkan status provider, feature flag/kill switch, privacy tier, dan ringkasan token per fitur/tenant).
- **Data Quality Otomatis**: Panel *Auto-Profile & Cleaning* sebelum/saat masuk Silver (deteksi kolom kosong, duplikat, outlier, format tanggal/angka otomatis 1-klik).
- **BI & Export Polish**: Penambahan template dashboard siap pakai per industri (Sales, Operasional/BBM, Keuangan) serta peningkatan alur export & sharing laporan.

### Fase 2 — Modul Analitik Prediktif & ML Terpisah (`worker/ml/`) (Minggu 4–7)
**Tujuan:** Memisahkan beban kerja *Machine Learning / Predictive* dari ETL reguler, dengan hasil prediksi yang terukur, transparan, dan langsung bisa divisualisasikan di Dashboard.

- **Refactor Worker ML**: Pecah `step_forecast`, `step_anomaly_detect`, `step_classify`, dan `step_insight` dari `worker/etl_runner.py` ke paket terpisah `worker/ml/` (`registry`, `forecast`, `anomaly`, `classify`, `backtest`).
- **Model Registry & Gold Output**: Setiap proses prediksi menyimpan hasil + interval kepercayaan + metadata model (algoritma, versi, `MAPE`/`RMSE`/`F1` backtest) ke tabel **Gold** di Lakehouse.
- **Wizard Prediktif 3-Klik**: Halaman/tab khusus **Analitik Prediktif** di atas tabel Lakehouse (pilih tabel → pilih target & horizon → jalankan → grafik *Aktual vs Prediksi*).
- **AI Evals Harness**: Benchmark otomatis mengikuti `docs/fde/EVALS_TEMPLATE.md` untuk akurasi SQL *Tanya Data* dan kualitas *Auto Dashboard*.

### Fase 3 — Skema Add-On AI & Pemisahan Layanan `gaung-ai` (Minggu 8–12)
**Tujuan:** Memungkinkan monetisasi fitur AI sebagai **add-on modular** dan memisahkan layanan *Agentic AI* secara fisik ketika pemicu skala terpenuhi.

- **Add-On & Entitlement Engine**: Paket modular per tenant (**Core** vs **Add-On Predictive ML** vs **Add-On Agentic AI**), ditegakkan di `lib/ai/gateway/`.
- **Ekstraksi Layanan `gaung-ai`** (hanya saat pemicu tercapai): Pisahkan orkestrator *Agentic AI* ke service tersendiri yang membaca data hanya lewat `/api/v1/tables` + `ApiKey`.
- **Human-in-the-Loop (HITL) Agent**: Persetujuan manusia wajib untuk setiap aksi tulis dari AI (Reverse ETL, alert, jadwal pipeline).
- **Scheduled Insight & Alerting**: Ringkasan eksekutif & notifikasi anomali otomatis terjadwal (Email / Webhook / WhatsApp).

### Fase 4 — Node GPU Dedicated & Kesiapan Enterprise (Bulan 4+)
**Tujuan:** Mendukung klien enterprise yang mewajibkan *data residency* penuh (self-hosted LLM) dan biaya inferensi flat pada volume tinggi.

- **Node GPU Terpisah**: Deploy vLLM / Ollama di node GPU terpisah, terhubung lewat `AI_BASE_URL` tanpa ubah kode bisnis.
- **Model Routing per Fitur**: Model kecil/cepat untuk `dashboard`/`analyst` dan model reasoning kuat untuk `copilot`/`tanya_data`.
- **Enterprise Security & Audit**: Audit log penuh query `governed_readonly_sql`, masking PII berbasis role, SSO (SAML/OIDC), dan opsi deployment private/on-prem.

---

## 3. Matriks Keputusan Upgrade Infrastruktur (VPS)

| Tahap | Spesifikasi Disarankan | Pemicu Pindah |
|---|---|---|
| **Tahap 0 (Saat Ini)** | 4 vCPU, 8 GB RAM + LLM via API hosted | Cukup untuk Fase 1 (dengan build Docker di GitHub Actions). |
| **Tahap 1 (CPU/NVMe)** | 4–8 vCPU KVM, 16 GB RAM, SSD NVMe | Saat `worker/ml/` rutin berjalan, RAM > 75% konsisten, atau > 10 user aktif bersamaan. |
| **Tahap 2 (Pisah Service)** | App+DB (16 GB NVMe) + Worker ML / `gaung-ai` | Saat job ML/Agent mulai mengganggu respons UI Dashboard atau butuh isolasi SLA. |
| **Tahap 3 (Node GPU)** | Tambah 1 node GPU dedicated (L4 / A10G / 4090 / A100) | Saat ada klien wajib *self-hosted LLM* / *on-prem*, atau biaya API LLM > biaya sewa GPU. |
