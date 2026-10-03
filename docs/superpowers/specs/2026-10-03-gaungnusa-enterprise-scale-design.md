# Spesifikasi Arsitektur: GaungNusa Enterprise Mid-Tier Upgrade (10GB Scale, Real-Time Streaming & Ant Design Pro UI)

- **Tanggal Dokumen**: 03 Oktober 2026
- **Status**: Disetujui (Approved)
- **Tingkat Kompleksitas**: Arsitektural (Multi-Subsystem)
- **Target Pengguna**: Tim Data Menengah, Analis Bisnis, dan Operasional Data Real-Time

---

## 1. Latar Belakang & Tujuan
GaungNusa awalnya didesain sebagai platform Lakehouse modern berbasis Next.js, DuckDB in-memory, Dagster, dan MinIO untuk kebutuhan UMKM/startup skala awal. 

Untuk meningkatkan level platform ke kelas menengah (*mid-tier analytics platform*) setara pengalaman Databricks/Blendata namun tetap berbiaya mandiri (*self-hosted*), GaungNusa memerlukan tiga pilar upgrade fundamental:
1. **Peningkatan Kapasitas & Efisiensi Data Engine**: Mampu mengeksekusi query dan transformasi data analitik skala **10GB+** secara reliabel tanpa out-of-memory (OOM) pada mesin virtual terbatas (RAM 4GB–8GB).
2. **Real-time Event Streaming**: Mendukung ingestion data streaming cepat melalui WebSocket & API Gateway, micro-batching langsung ke Parquet Lakehouse (Bronze), dan visualisasi live counter/latency.
3. **Proprietary Enterprise Web UI**: Mengadopsi **Ant Design Pro** (`antd`, `@ant-design/icons`, `@ant-design/pro-components`) dengan kustomisasi tema eksklusif (*Dark Slate Gold Palette*) untuk memberikan UX enterprise setara Databricks, dilengkapi fitur produktivitas tinggi: Command Palette (`Ctrl+K`), Global Notification Drawer, dan Real-time Streaming Monitor.

---

## 2. Arsitektur Keseluruhan Sistem

```mermaid
flowchart TD
    subgraph Ingestion Layer
        direction TB
        IoT[IoT / Webhook / App Events] -->|HTTP / WS Ingest| StreamGateway[Stream Ingestion Gateway]
        BatchFiles[CSV / Excel / Parquet Files] -->|File Upload| BatchIngest[Batch Ingest Handler]
    end

    subgraph Streaming & Buffer Engine
        StreamGateway --> MemBuffer[Redis / In-Memory Micro-Batch Buffer]
        MemBuffer -->|Flush per 5s or 5k records| BronzeParquet[(MinIO Bronze Lakehouse)]
        StreamGateway -->|Broadcast Events| WSBroadcaster[WebSocket Server :3006/api/stream]
    end

    subgraph Analytical Query Engine - DuckDB 10GB+
        BronzeParquet --> DuckDBEngine[DuckDB Persistent Storage Engine]
        MinIOSilver[(MinIO Silver Cleaned)] --> DuckDBEngine
        MinIOGold[(MinIO Gold Aggregates)] --> DuckDBEngine
        
        DuckDBEngine -.-> TempDisk[Disk-backed Spilling /app/data/duckdb_temp]
        DuckDBEngine -.-> MemGuard[Resource Guard: Max 4GB RAM + Multi-threading]
    end

    subgraph Presentation Layer - Ant Design Pro UI
        WSBroadcaster -->|Live Telemetry & Metrics| StreamUI[Stream Real-time Monitor]
        WSBroadcaster -->|Live Job Status| NotifUI[Notification Center]
        DuckDBEngine -->|Query Results & Tables| ProTableUI[Ant Design ProTable & Dashboards]
        GlobalSearch[Command Palette Ctrl+K] --> ProLayout[Ant Design ProLayout Navigation]
    end
```

---

## 3. Spesifikasi Sub-Sistem

### 3.1. Sub-Sistem 1: Optimasi Query Engine DuckDB (10GB+ Data Scale)
#### Masalah Saat Ini
Saat ini, file `lib/duckdb.ts` menginisialisasi DuckDB menggunakan `:memory:`. Pada dataset di atas 1GB–2GB, memori VPS cepat habis sehingga query mengalami crash (OOM Kill).

#### Solusi & Arsitektur Baru
1. **Persistent / Hybrid Disk-Backed Engine**:
   - DuckDB dikonfigurasi menggunakan file basis data disk lokal pada direktori aman `/app/data/gaungnusa.duckdb` dengan direktori kerja penampung luapan: `/app/data/duckdb_temp`.
   - Mengaktifkan konfigurasi DuckDB otomatis pada saat inisialisasi:
     ```sql
     SET temp_directory = '/app/data/duckdb_temp';
     SET max_memory = '4GB'; -- Dapat diatur melalui ENV DUCKDB_MAX_MEMORY
     SET threads = 4;        -- Disesuaikan dengan CPU core
     SET preserve_insertion_order = false;
     ```
2. **Out-of-Core Execution & Spilling**:
   - Ketika proses agregasi, sort, atau hashing dataset 10GB melebihi RAM 4GB, DuckDB secara otomatis mengalirkan blok perantara (*intermediate buffers*) ke disk temporary tanpa memutus koneksi atau menyebabkan kernel crash.
3. **Partitioned Hive Parquet Ingestion**:
   - Transformasi Silver dan Gold diorganisir menggunakan partisi berbasis direktori Hive (`year=YYYY/month=MM/`), memungkinkan DuckDB melakukan *partition pruning* dan *pushdown projection* sehingga hanya membaca file Parquet yang diperlukan dalam hitungan ratusan milidetik.
4. **Query Concurrency & Timeout Safety**:
   - Mempertahankan `lib/queryGuard.ts` untuk validasi keamanan SQL dan membatasi runtime maksimum query sebesar 60 detik secara default.

---

### 3.2. Sub-Sistem 2: Real-Time Streaming & WebSocket Bus
#### Komponen & Protokol
1. **WebSocket Gateway (`/api/stream`)**:
   - Memanfaatkan library `ws` yang sudah ada pada port server Next.js.
   - Endpoint menerima koneksi subscriber dari antarmuka pengguna untuk channel:
     - `channel:telemetry`: Mengirim statistik CPU, throughput event per detik (EPS), status buffer, dan memory usage.
     - `channel:pipeline-events`: Mengirim log dan status progres run pipeline ETL secara real-time.
     - `channel:stream-ingest`: Menampilkan 10 record terbaru yang masuk ke sistem secara live.
     - `channel:alerts`: Mengirim push notifikasi instan ketika terjadi kegagalan pipeline atau peringatan integritas data.
2. **Ingestion API & Micro-Batching Buffer**:
   - Endpoint HTTP `POST /api/sources/stream-ingest`: Menerima event JSON cepat dari sistem eksternal.
   - Buffer menampung antrean event di memori/Redis; jika buffer mencapai **5.000 event** atau telah berlalu **5 detik**, *worker* secara otomatis memformat data menjadi file Parquet baru dan mengunggahnya ke bucket `gaungnusa-bronze/streaming/YYYY/MM/DD/batch_<timestamp>.parquet`.
3. **Fail-safe & Heartbeat**:
   - Mekanisme ping-pong otomatis setiap 30 detik untuk mendeteksi putusnya koneksi jaringan klien dan melakukan rekoneksi transparan tanpa refresh halaman.

---

### 3.3. Sub-Sistem 3: Proprietary UI Migration ke Ant Design Pro
#### Desain & Identitas Visual
- **Tema**: Enterprise Dark Slate dengan sentuhan Gold (#D4A853) khas GaungNusa.
- **Library**: `antd`, `@ant-design/icons`, `@ant-design/pro-components`.
- **Global Provider**: Menggunakan `ConfigProvider` dari Ant Design dengan `theme={{ algorithm: theme.darkAlgorithm, token: { colorPrimary: '#D4A853', borderRadius: 6 } }}`.

#### Standar Halaman & Komponen
1. **Master Layout (`ProLayout`)**:
   - Sider navigasi collapsible yang mulus, breadcrumb otomatis, header bar terintegrasi dengan Tenant Selector, tombol Command Palette, dan lonceng Notifikasi Real-time.
2. **ProTable**:
   - Menggantikan tabel HTML/Tailwind biasa pada menu Sources, Pipelines, Lakehouse, dan Audit Logs.
   - Fitur bawaan: Pencarian teks bebas, filter per kolom, pagination adaptif, pemilihan densitas (compact/default), toggle visibilitas kolom, dan export instan.
3. **Command Palette (`Ctrl+K` / `Cmd+K`)**:
   - Modal pencarian cepat untuk melompat ke tabel Lakehouse, pipeline, source, halaman streaming, atau memicu aksi cepat seperti "Jalankan Pipeline" atau "Buat Source Baru".
4. **Global Notification Center**:
   - Drawer sisi kanan yang menampilkan riwayat notifikasi event real-time, status eksekusi ETL, dan alert anomali data.

---

### 3.4. Sub-Sistem 4: Modul & Halaman Baru
1. **Real-Time Streaming Monitor (`/streaming`)**:
   - Indikator KPI: Event Ingestion Rate (EPS), Active WS Clients, Current Buffer Queue, Parquet Flush Frequency.
   - Grafik Area Live: Fluktuasi throughput data masuk secara detik-ke-detik.
   - Live Event Ticker: Feed data JSON mentah yang masuk secara real-time dengan kemampuan pause/resume feed.
2. **System & Storage Health (`/health-monitor`)**:
   - Status visual cluster: MinIO S3 storage usage (Bronze/Silver/Gold), DuckDB persistent disk usage & temp spill directory size, Redis memory consumption, dan PostgreSQL connection pool.
   - Tombol manual maintenance: Clean DuckDB Temp Cache & Purge Inactive Buffers.

---

## 4. Daftar Halaman yang Dimigrasi ke Ant Design Pro

| Rute URL | Nama Modul | Komponen Kunci Baru |
|:---|:---|:---|
| `/dashboard` | Dashboard Utama | `ProCard`, Statistic Cards, AntD Responsive Grid |
| `/sources` | Data Sources Management | `ProTable` dengan filter status, modal upload step-by-step |
| `/pipelines` | ETL Pipelines | `ProTable` daftar pipeline, status badge interaktif |
| `/pipelines/[id]` | Pipeline Visual Canvas | Diagram node terintegrasi + AntD toolbar |
| `/lakehouse` | Lakehouse Explorer | `ProTable` dengan metadata visual per layer (Bronze, Silver, Gold) |
| `/lineage` | Data Lineage | Visual graph canvas dengan kontrol AntD drawer |
| `/reverse-etl` | Reverse ETL Push | `ProTable` tujuan push, form konfigurasi webhook/sheets |
| `/tanya-data` | Tanya Data AI Engine | AntD Chat layout, dynamic SQL results `ProTable`, auto-chart |
| `/streaming` *(Baru)* | Real-time Streaming Monitor | Live throughput charts, buffer metrics, real-time table ticker |
| `/health-monitor` *(Baru)* | System & Engine Health | Storage meter, RAM/Disk spill gauge, connection status |

---

## 5. Rencana Dependensi & Lingkungan Eksekusi
- **Paket NPM yang ditambahkan**:
  - `antd`: ^5.x (Enterprise Component Library)
  - `@ant-design/icons`: ^5.x (Icon System)
  - `@ant-design/pro-components`: ^2.x (ProTable, ProLayout, ProCard, ProForm)
- **Persistensi File & Direktori Docker**:
  - Penambahan volume direktori data: `./data/duckdb:/app/data` pada `docker-compose.yml` agar file database persistent dan direktori spill tidak hilang saat restart container.

---

## 6. Kriteria Keberhasilan (Acceptance Criteria)
1. Query agregasi DuckDB pada dataset berukuran 10GB dapat selesai secara sukses dengan pemanfaatan disk-spill tanpa menyebabkan service Node.js crash.
2. Endpoint `/api/sources/stream-ingest` dapat menerima event data kontinu dan secara otomatis mem-flush ke Parquet di MinIO setiap 5 detik atau 5.000 row.
3. Klien antarmuka pada `/streaming` menerima telemetri dan log secara real-time via WebSocket tanpa delay manual polling.
4. Seluruh antarmuka aplikasi berjalan di atas Ant Design Pro dengan tema Dark Slate Gold yang konsisten, responsif, dan bebas error render.
5. Command Palette (`Ctrl+K`) dapat dipanggil dari halaman manapun untuk navigasi cepat.
