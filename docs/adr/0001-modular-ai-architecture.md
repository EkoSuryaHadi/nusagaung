# ADR-0001: Arsitektur Modular AI, Gateway Terpadu, dan Peta Jalan Pemisahan Layanan

- **Status**: Diterima (Fase 0 sedang diimplementasikan)
- **Tanggal**: 2027-01-01
- **Konteks**: GaungNusa Data Lakehouse (Next.js 16 + PostgreSQL + DuckDB + Python ETL Worker)

---

## 1. Konteks & Masalah

Saat ini kapabilitas AI di GaungNusa tersebar di beberapa area tanpa batas modul atau klien HTTP yang seragam:
- 8 file `lib/ai-*.ts` dan 7 file `lib/data-analyst/*.ts` bercampur di `lib/`.
- 5 API route (`copilot/chat`, `dashboards/ai-generate`, `dashboards/ai-recommend`, `lakehouse/analyze`, `tanya-data`) tersebar di 4 namespace berbeda.
- Pemanggilan `fetch(\`\${baseUrl}/chat/completions\`)` dilakukan terpisah di 4 tempat (`lib/data-analyst/ai.ts`, `ai-generate`, `ai-recommend`, `copilot/chat`, dan `tanya-data`), tanpa satu pintu untuk timeout, retry, feature flag, atau pencatatan pemakaian token per tenant.
- Fitur prediktif (`step_forecast`, `step_anomaly_detect`, `step_classify`, `step_insight`) masih menyatu di dalam `worker/etl_runner.py`.
- Infrastruktur produksi saat ini berjalan pada satu VPS 8 GB RAM (`206.237.98.72`) tanpa GPU.

---

## 2. Keputusan Arsitektur

### A. Pisahkan 3 Beban Kerja yang Berbeda Sifat
1. **Visual + Insight Deskriptif (`viz` & `analyst`)**: cepat, *request-response*, memakai aturan deterministik + LLM ringan hanya untuk penamaan label dan tata letak widget. Tetap berada di aplikasi utama.
2. **Prediktif / ML (`predictive`)**: bersifat batch & CPU-bound (`scikit-learn`, `statsmodels`). Dijalankan di worker Python sebagai langkah pipeline dan menyimpan hasilnya sebagai tabel Gold beserta metadata model, versi, dan error backtest.
3. **Agentic AI (`agent` — Copilot & Tanya Data)**: multi-turn, memanggil tool, dan latensi tidak deterministik. Dipisah di level kode terlebih dahulu, dan dipisah menjadi **orkestrasi agent (CPU)** vs **endpoint inferensi model (`AI_BASE_URL`, bisa API hosted atau server GPU vLLM/Ollama)**.

### B. Kontrak Privasi Dua Tingkat (*Two-Tier Privacy Contract*)
- **`metadata_only`** (`dashboard`, `analyst`): Model **hanya** menerima nama kolom, tipe data, dan ringkasan statistik agregat — **tidak pernah** menerima isi sel mentah/teks sensitif, dan AI tidak bisa mengubah hasil perhitungan.
- **`governed_readonly_sql`** (`copilot`, `tanya_data`): Model dapat membuat atau menjalankan kueri `SELECT` yang wajib melewati `validateSafeLakehouseSelect` (AST guard), role PostgreSQL `gaung_ai_readonly`, masking PII non-ADMIN, pembatasan baris, dan isolasi tenant. Setiap aksi tulis (mis. Reverse ETL) wajib persetujuan manusia.

### C. Peta Jalan 4 Fase
- **Fase 0 (Saat ini — Modular Monolith & Gateway Terpadu)**:
  - Menyatukan seluruh kode AI di `lib/ai/{gateway,guard,viz,analyst,agent}/` dengan shim re-export sementara agar zero breaking change.
  - Satu klien `callChatCompletion` di `lib/ai/gateway/client.ts` (satu-satunya tempat yang memanggil `/chat/completions`), dilengkapi pencatatan token per tenant, retry terkendali, dan kill switch per fitur (`AI_ENABLE_VIZ`, `AI_ENABLE_ANALYST`, `AI_ENABLE_AGENT`).
  - Aturan ESLint `no-restricted-imports` melarang `viz`, `analyst`, `guard`, dan `gateway` mengimpor `agent`.
- **Fase 1 (Worker ML Terpisah)**: Memecah `step_forecast`, `step_anomaly_detect`, `step_classify` dari `etl_runner.py` ke `worker/ml/` dengan registry model dan pencatatan error backtest (`MAPE`/`RMSE`) ke tabel Gold.
- **Fase 2 (Layanan `gaung-ai` Terpisah — jika pemicu terpenuhi)**: Hanya dilakukan jika butuh GPU self-hosted, job agent panjang, isolasi tenant khusus, atau tim terpisah. Layanan ini membaca data melalui `/api/v1/tables` + `ApiKey`, bukan koneksi DB langsung.
- **Fase 3 (Node GPU Dedicated)**: Menjalankan vLLM/Ollama di node GPU terpisah dan mengarahkannya lewat `AI_BASE_URL` serta override model per fitur/tenant (`AI_MODEL_DASHBOARD`, `AI_MODEL_ANALYST`, `AI_MODEL_COPILOT`, `AI_MODEL_TANYA_DATA`).

---

## 3. Konsekuensi

- **Positif**: Tidak menambah beban operasional atau kontainer baru di VPS 8 GB saat ini; satu pintu untuk mengaudit privasi, biaya token, dan mematikan fitur AI secara instan saat insiden; siap menunjuk server GPU kapan saja tanpa ubah logika bisnis.
- **Netral**: Membutuhkan disiplin menjaga batas impor antar-modul (dijamin oleh ESLint + unit test invarian codebase).
