# GaungNusa vs DataBlend: Analisis Komparatif & Rencana Peningkatan Bertahap (Phased Roadmap)

> **Dokumen Strategis Produk & Arsitektur Teknikal**  
> **Platform:** GaungNusa — Enterprise Modern Data Lakehouse & Visual Analytics  
> **Versi:** 1.0  
> **Tanggal:** 13 September 2026  
> **Status:** Approved for Implementation (Target Branch: `staging`)

---

## 1. Executive Summary

Dokumen ini menyajikan perbandingan komprehensif antara **GaungNusa** dengan **DataBlend** (serta standar modern data blending & integration platform), mengidentifikasi keunggulan kompetitif, kesenjangan fitur (*gap analysis*), dan menyusun **Peta Jalan Peningkatan Bertahap (Phased Roadmap 4-Fase)** untuk memperkuat keandalan (*robustness*), kapabilitas blending multi-sumber, kepatuhan tata kelola (*governance*), serta akselerasi fitur masa depan berbasis **PySpark & RAG (Retrieval-Augmented Generation)**.

---

## 2. Matriks Analisis Komparatif (GaungNusa vs DataBlend)

| Dimensi Evaluasi | **DataBlend** (Enterprise iPaaS / Blending) | **GaungNusa** (Kondisi Saat Ini) | Nilai Tambah & Gap GaungNusa |
| :--- | :--- | :--- | :--- |
| **Arsitektur Penyimpanan** | Proprietary cloud cache / relasional multi-tenant | **3-Tier Medallion Lakehouse** (Bronze → Silver → Gold) di atas MinIO S3 & Apache Parquet | 🏆 **GaungNusa Unggul:** Format terbuka Apache Parquet dengan kompresi Snappy jauh lebih hemat storage dan siap untuk big data skala besar. |
| **Mesin Pemrosesan & Kueri (OLAP)** | Cloud database compute standard | **Vectorized DuckDB Engine (C++)** in-process + PostgreSQL meta-store | 🏆 **GaungNusa Unggul:** Agregasi analitik kolumnar berkecepatan tinggi (< 50ms) tanpa biaya compute warehouse eksternal. |
| **Visualisasi & Business Intelligence** | Terbatas (fokus integrasi; harus di-push ke Tableau/PowerBI/Metabase) | **Native Drag & Drop Dashboard Builder** (Recharts, react-grid-layout, metric cards) | 🏆 **GaungNusa Unggul:** Solusi *all-in-one* mandiri dari ingestion sampai visualisasi tanpa lisensi tools BI terpisah. |
| **Kedaulatan & Keamanan Data** | SaaS Cloud (US/Multi-region hosted) | **100% Self-Hosted & On-Premise Ready** (Docker, Podman, Kubernetes) | 🏆 **GaungNusa Unggul:** Kepatuhan mutlak regulasi kedaulatan data (Data Sovereignty) di Indonesia (BUMN, finansial, kesehatan). |
| **Konektor Sumber Data** | Ratusan konektor pre-built (NetSuite, QuickBooks, Salesforce, Workday, REST) | Upload File (CSV, Excel, JSON) + Konektor API REST & PostgreSQL generik | ⚠️ **Gap:** Perlu penambahan konektor siap pakai populer (Google Sheets, Remote DBs, Webhook listener). |
| **Penanganan Baris Rusak (*Quarantine/Exception*)** | Otomatis: Bad rows diisolasi ke tabel karantina, pipeline tetap sukses | Fail-on-error: Error validasi berat berpotensi menggagalkan run pipeline | ⚠️ **Gap Prioritas:** Perlu *Exception Quarantine Table* agar data valid tetap masuk ke Silver/Gold. |
| **Visual Formula & Transformation** | Formula builder no-code (regex, conditional `IF/THEN`, vlookup-style blending) | Transformasi berbasis Python ETL Worker & JSON Step configs | ⚠️ **Gap:** Perlu antarmuka visual untuk manipulasi rumus kolom dan pemetaan relasi data. |
| **Reverse ETL (Push Destination)** | Mengirim kembali data olahan ke ERP, CRM, atau spreadsheet pelaporan | Hasil data menetap di Gold Layer & Dashboard | ⚠️ **Peluang Ekspansi:** Menambahkan kemampuan push ke Webhook, Google Sheets, atau SFTP. |
| **AI & Natural Language Support** | Baru menjajaki integrasi AI field mapping | Skema ML Model & Insight sudah ada, siap integrasi RAG | 🚀 **Diferensiasi Masa Depan:** Integrasi "Tanya Data Lakehouse" berbasis Text-to-SQL + Vector Search. |

---

## 3. Arsitektur Komparasi

### Alur Kerja DataBlend (iPaaS Tradisional)
```
Source (ERP/CRM/Files) ──▶ DataBlend Engine (Cloud Transform) ──▶ Destination (BI/Other SaaS)
```

### Alur Kerja GaungNusa (Modern All-in-One Data Lakehouse)
```
┌─────────────────┐       ┌─────────────────────────────────────────────────────────┐       ┌───────────────────┐
│  Data Sources   │       │               GaungNusa Lakehouse Engine                │       │  Insight Outputs  │
│  - CSV / Excel  │       │                                                         │       │                   │
│  - JSON / API   │ ────▶ │  [Bronze (MinIO)] ──▶ [Silver] ──▶ [Gold Parquet]       │ ────▶ │  Native Dashboard │
│  - Database PG  │       │           │              │             │                │       │  Metabase Embed   │
│  - Webhook      │       │     (Ingest)        (Clean &)      (DuckDB Aggregates)  │       │  Reverse ETL Push │
└─────────────────┘       │                     (Validate)                          │       └───────────────────┘
                          └─────────────────────────────────────────────────────────┘
```

---

## 4. Rencana Peningkatan Bertahap (Phased Roadmap)

```mermaid
gantt
    title Roadmap Peningkatan GaungNusa (2026 - 2027)
    dateFormat  YYYY-MM
    section Phase 1: Robustness
    Exception Quarantine & Bad-Row Handling       :p1_1, 2026-10, 30d
    Visual Field Expression & Formula Mapping     :p1_2, 2026-10, 45d
    Automated Alerting (Email/Webhook/Telegram)   :p1_3, 2026-11, 20d
    section Phase 2: Ingestion & Blending
    Pre-Built Connectors (Google Sheets, Remote DB):p2_1, 2026-11, 45d
    Advanced Data Blending & Fuzzy Match Join     :p2_2, 2026-12, 30d
    Schema Drift & Auto-Casting Engine            :p2_3, 2026-12, 30d
    section Phase 3: Governance & Reverse ETL
    Column-Level Lineage & Dependency Tracing     :p3_1, 2027-01, 30d
    Reverse ETL (Push to Webhook, Sheets, S3)     :p3_2, 2027-01, 35d
    Automated Data Quality & Anomaly Rules        :p3_3, 2027-02, 25d
    section Phase 4: AI & Big Data Scale
    RAG "Tanya Data Lakehouse" (pgvector + LLM)   :p4_1, 2027-02, 45d
    PySpark Distributed Worker (> 10GB datasets)  :p4_2, 2027-03, 45d
```

---

### 🟢 Phase 1: Fondasi Keandalan & Error Resilience (Bulan 1–2)
**Fokus Utama:** Menyamai keandalan pemrosesan DataBlend dalam menangani data kotor di dunia nyata (*dirty real-world data*).

1. **Exception Handling & Bad-Row Quarantine**:
   - Menambahkan tabel khusus `_quarantine_[source_name]` di PostgreSQL / MinIO.
   - Baris data yang gagal validasi tipe atau melanggar rule integritas tidak lagi menggagalkan run.
   - Baris valid tetap diproses ke Silver layer; baris error dicatat beserta alasan kegagalan dan dapat diunduh untuk dikoreksi pengguna.
2. **Visual Step Expression & Field Mapping Builder**:
   - UI visual untuk melakukan:
     - Rename kolom & Type Casting aman (`SAFE_CAST`).
     - Pembersihan string: Trim, Uppercase, Lowercase, Regex Replace.
     - Penanganan nilai kosong: Coalesce / Default values (`IF NULL THEN 'Unknown'`).
3. **Engine Notifikasi & Alerting Terintegrasi**:
   - Pengiriman alert kegagalan pipeline / lonjakan baris karantina ke Webhook (Slack, Discord, Telegram) atau Email berbasis preferensi tenant.

---

### 🟡 Phase 2: Konektivitas Multi-Source & Advanced Blending (Bulan 2–3)
**Fokus Utama:** Memperluas ragam sumber data masuk dan kemampuan penggabungan heterogen.

1. **Konektor Siap Pakai (Pre-Built Connectors)**:
   - **Google Sheets Connector**: Integrasi langsung via Google Cloud Service Account.
   - **Remote Relational DBs**: Wizard koneksi langsung ke MySQL, SQL Server, dan PostgreSQL eksternal dengan schema introspection.
2. **Advanced Data Blending (Multi-Key & Fuzzy Join)**:
   - Fitur visual join: Inner Join, Left Outer Join, Full Outer Join, dan Anti-Join (mencari data yang tidak cocok).
   - Fitur **Fuzzy Matching** untuk mencocokkan teks bertoleransi typo (misal: standardisasi nama wilayah atau entitas vendor).
3. **Schema Drift Handling**:
   - Deteksi perubahan skema otomatis saat ingest file berkala (penambahan kolom baru atau perubahan urutan tanpa mematahkan pipeline Parquet).

---

### 🔵 Phase 3: Enterprise Governance & Reverse ETL (Bulan 3–4)
**Fokus Utama:** Kepatuhan tata kelola mendalam dan kemampuan distribusi data dua arah.

1. **Column-Level Lineage Visualizer**:
   - Mengembangkan halaman [app/(app)/lineage](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lineage) untuk melacak asal-usul data dari level kolom:
     *Contoh:* Kolom `net_sales` di Gold berasal dari formula `(price * qty) - discount` pada tabel Silver, yang bersumber dari `raw_orders.csv` di Bronze.
2. **Reverse ETL (Push Outbound Destinations)**:
   - Memberikan kemampuan menjadwalkan pengiriman data layer Gold ke tujuan eksternal:
     - Push JSON payload ke webhook ERP/CRM.
     - Ekspor terjadwal ke Google Sheets atau Amazon S3 / SFTP pihak ketiga.
3. **Data Quality Assertions & Automated Scoring**:
   - Rule builder untuk assert data (`completeness`, `uniqueness`, `range limits`).
   - Penilaian berkala skor kualitas data yang tampil di kartu metadata tabel Lakehouse.

---

### 🟣 Phase 4: AI Lakehouse "Tanya Data" & PySpark Distributed Scale (Bulan 4–6)
**Fokus Utama:** Diferensiasi mutakhir yang melompati platform data blending konvensional.

1. **RAG & Text-to-SQL ("Tanya Gaung")**:
   - Mengindeks metadata schema tabel Gold dan kamus bisnis menggunakan `pgvector` di PostgreSQL.
   - Memungkinkan user bertanya dalam bahasa alami (misal: *"Tampilkan tren penjualan tertinggi di Pulau Jawa kuartal ini"*).
   - Sistem menghasilkan query DuckDB yang tervalidasi oleh `queryGuard.ts` dan menampilkan grafik instan.
2. **Distributed Compute Engine (DuckDB + PySpark Hybrid)**:
   - **Data Kecil - Menengah (< 5 GB)**: Dieksekusi cepat di-memory oleh DuckDB.
   - **Data Skala Besar (> 10 GB)**: Dagster secara otomatis mendelegasikan tugas ke worker **PySpark** untuk distributed batch chunking dan embedding tanpa risiko Out-Of-Memory (OOM).

---

## 5. Ringkasan Matriks Pengiriman (Deliverables Summary)

| Fase | Target Waktu | Output Utama | Dampak Bisnis |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Q4 2026 | Bad-row Quarantine, Visual Field Mapping, Alerting | Tingkat keberhasilan pipeline mendekati 99.9% tanpa henti karena data kotor. |
| **Phase 2** | Q4 2026 - Q1 2027 | Google Sheets & DB Connectors, Fuzzy Join, Schema Drift | Mempercepat onboarding data pelanggan dari berbagai format tanpa bantuan teknis. |
| **Phase 3** | Q1 2027 | Column-level Lineage, Reverse ETL, Quality Assertions | Kesiapan sertifikasi kepatuhan data enterprise dan integrasi ekosistem operasional. |
| **Phase 4** | Q2 2027 | RAG "Tanya Data" Natural Language, PySpark Big Data | Pengalaman user revolusioner dengan GenAI dan skalabilitas tak terbatas. |

---

*Dokumen ini dirancang sebagai acuan arsitektur tim teknis GaungNusa dan panduan rilis fitur pada branch `staging`.*
