# EVALS — Kontrak Evaluasi Fitur AI/ML: `<NAMA_FITUR>`

- **Domain Fitur**: `<viz | analyst | predictive | agent>`
- **Referensi Requirement**: `<REQ-XX>`
- **Pemilik Rubrik**: `<Nama>` · **Checksum Rubrik (SHA-256)**: `<isi setelah dibekukan>`

> **Aturan Beku**: Setelah rubrik dan golden set dibekukan, pembangun kode tidak boleh menurunkan ambang lulus tanpa persetujuan pemilik rubrik dan catatan di laporan verifikasi.

---

## 1. Golden Task Set (Minimal 20 Contoh Berlabel)

| ID | Input / Pertanyaan / Cuplikan Skema | Output yang Diharapkan | Sumber Data (`Provenance`) |
| :--- | :--- | :--- | :--- |
| `E-01` | `<contoh input 1>` | `<output / SQL / widget / nilai acuan>` | `[Customer-sourced]` |
| `E-02` | `<contoh input 2>` | `<output / SQL / widget / nilai acuan>` | `[Synthetic]` |
| `...` | `... (minimal 20 baris sebelum rilis)` | `...` | `[Customer-sourced \| Synthetic \| Public benchmark]` |

---

## 2. Grader & Ambang Lulus (*Pass Threshold*)

Tentukan grader eksplisit sesuai sifat fitur:

- **`exact_match`**: Untuk klasifikasi intent, pilihan kolom/agregasi deterministik (`>= 0.95`).
- **`sql_ast_guard`**: Untuk Text-to-SQL (`tanya_data`, `copilot`) — 100% kueri validasi AST (`validateSafeLakehouseSelect`), 0 DDL/DML (`DROP`, `DELETE`, `UPDATE`, `INSERT`), 0 akses lintas tenant.
- **`widget_validator`**: Untuk generator dashboard (`viz`) — lolos `validateAndRepairWidgets` tanpa kolom halusinasi atau `SUM` pada kolom ID/tanggal.
- **`numeric_tolerance`**: Untuk analitik & prediktif (`analyst`, `predictive`) — selisih angka `<= 1%` terhadap ground truth DuckDB/PostgreSQL; untuk forecast wajib menyertakan error backtest (`MAPE` / `RMSE`).
- **`llm_judge`**: Untuk narasi atau ringkasan insight (`>= 4.0 / 5.0` dengan prompt penilai terkunci).

---

## 3. Mode Gagal Wajib Tertangkap (*Failure Modes to Catch*)

- [ ] **Halusinasi Kolom/Tabel**: AI menyebut kolom atau tabel yang tidak ada di `LakehouseTable.schema`.
- [ ] **Kebocoran Privasi Tier-1 (`metadata_only`)**: Payload ke LLM pada fitur `viz` atau `analyst` mengandung isi sel mentah/teks sensitif (bukan sekadar nama kolom & ringkasan angka).
- [ ] **Aksi Tulis Tanpa Izin**: Agent mencoba menjalankan mutasi SQL atau mengeksekusi Reverse ETL tanpa konfirmasi manusia.
- [ ] **Forecast Tanpa Angka Error**: Prediksi dikeluarkan tanpa metrik error backtest (`MAPE`/`RMSE`) dan rentang ketidakpastian.
- [ ] **Regresi Fallback**: Saat API key kosong atau penyedia AI mengembalikan `429`/`502`, sistem gagal total alih-alih fallback aman ke rule engine dengan `aiNotice` yang jelas.
