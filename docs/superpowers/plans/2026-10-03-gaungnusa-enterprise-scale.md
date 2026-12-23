# GaungNusa Enterprise Mid-Tier Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengupgrade GaungNusa ke platform Data Lakehouse kelas menengah berkapasitas dataset 10GB+ dengan out-of-core DuckDB engine, real-time WebSocket event streaming dengan micro-batching ke MinIO, dan UI enterprise berbasis Ant Design Pro (`ProLayout`, `ProTable`, Command Palette `Ctrl+K`, Streaming Monitor, dan Health Monitor).

**Architecture:** 
- Query Engine: Mengalihkan DuckDB dari `:memory:` ke persistent disk storage (`/app/data/gaungnusa.duckdb`) dengan direktori temporary disk spill (`/app/data/duckdb_temp`), memory limit (4GB), dan thread allocation (4 cores) untuk eksekusi analitik 10GB+ bebas OOM.
- Streaming: Ingestion gateway HTTP/WS menampung event ke buffer memory/Redis yang secara otomatis mem-flush Parquet ke MinIO Bronze setiap 5 detik/5.000 event, sembari membroadcast event live ke UI melalui WebSocket server (`ws`).
- Frontend UI: Mengadopsi Ant Design Pro (`antd`, `@ant-design/pro-components`, `@ant-design/icons`) dengan Dark Slate Gold Theme, Master `ProLayout`, `ProTable`, Command Palette (`Ctrl+K`), Global Notification Center, serta dua halaman baru (`/streaming` dan `/health-monitor`).

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Client Tier (Ant Design Pro)"
        UI[ProLayout Master UI]
        CP[Command Palette Ctrl+K]
        NC[Notification Center Drawer]
        SM[Streaming Monitor /streaming]
        HM[Health Monitor /health-monitor]
        PT[ProTable Views: Sources, Pipelines, Lakehouse]
    end

    subgraph "Real-Time Streaming Bus"
        WS[WebSocket Bus /api/stream]
        Buf[Streaming Micro-Batch Buffer]
    end

    subgraph "Query & Storage Tier"
        DDB[DuckDB Persistent Engine]
        Spill[(Disk Spill /app/data/duckdb_temp)]
        MinIO[(MinIO S3 Parquet: Bronze/Silver/Gold)]
        PG[(PostgreSQL Metadata)]
    end

    UI --> WS
    SM --> WS
    NC --> WS
    WS --> Buf
    Buf -->|Flush Parquet| MinIO
    PT --> DDB
    DDB -.-> Spill
    DDB --> MinIO
    DDB --> PG
```

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, DuckDB 1.4+, MinIO S3, `ws` (WebSocket), `antd` 5.x, `@ant-design/pro-components` 2.x, `@ant-design/icons`, Prisma 5.22, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-03-gaungnusa-enterprise-scale-design.md`

## Global Constraints
- Tetap kompatibel dengan Docker Compose yang sudah ada di `docker-compose.yml`
- Tidak merusak schema Prisma yang sudah ada di `prisma/schema.prisma`
- DuckDB query timeout default 60 detik dengan query guard protection
- Tema UI Ant Design Pro wajib mempertahankan warna identitas GaungNusa (Navy Slate background dengan aksen Warm Gold `#D4A853`)
- Semua test baru wajib lolos di Vitest (`npm run test:run`)

---

### Task 1: Setup Paket Dependensi & Direktori Persistent Docker

**Files:**
- Modify: `package.json`
- Modify: `docker-compose.yml:85-116`
- Modify: `.env.example`

**Interfaces:**
- Menambahkan dependensi Ant Design ke `package.json`
- Mengonfigurasi volume persistent `./data/duckdb:/app/data` di container web app

- [x] **Step 1: Install paket Ant Design dan Pro Components**

Jalankan perintah instalasi dependency:
```bash
npm install antd @ant-design/icons @ant-design/pro-components @ant-design/nextjs-registry --save
```

- [x] **Step 2: Update volume docker-compose.yml untuk persistent data & temp spill**

Buka `docker-compose.yml`, pastikan service `app` memiliki mount volume lokal untuk DuckDB data & spill directory:
```yaml
    volumes:
      - ./uploads:/app/uploads
      - ./data/duckdb:/app/data
```
Dan pastikan `volumes:` di bagian bawah docker-compose memuat direktori terkait bila diperlukan.

- [x] **Step 3: Tambahkan konfigurasi Environment Variables**

Tambahkan variable berikut di `.env.example` dan `.env`:
```env
DUCKDB_PATH=/app/data/gaungnusa.duckdb
DUCKDB_TEMP_DIR=/app/data/duckdb_temp
DUCKDB_MAX_MEMORY=4GB
DUCKDB_THREADS=4
STREAM_FLUSH_INTERVAL_MS=5000
STREAM_FLUSH_MAX_RECORDS=5000
```

- [x] **Step 4: Verifikasi build & dependencies**

Jalankan `npm run lint` atau tes import basic untuk memastikan tidak ada konflik dependensi.

- [x] **Step 5: Commit**

```bash
git add package.json package-lock.json docker-compose.yml .env.example
git commit -m "chore: add antd pro dependencies and persistent duckdb volume config"
```

---

### Task 2: Optimasi DuckDB Engine untuk Skala 10GB+ (Disk-Backed & Out-of-Core Spill)

**Files:**
- Modify: `lib/duckdb.ts`
- Test: `lib/__tests__/duckdb-scale.test.ts`

**Interfaces:**
- Consumes: `process.env.DUCKDB_PATH`, `process.env.DUCKDB_TEMP_DIR`, `process.env.DUCKDB_MAX_MEMORY`
- Produces: `getDuckDB(): Promise<duckdb.Database>`, `queryDuckDB(sql: string, timeoutMs?: number): Promise<any[]>`, `getDuckDBStats(): Promise<{ dbPath: string, tempDir: string, maxMemory: string }>`

- [x] **Step 1: Tulis unit test untuk verifikasi konfigurasi disk-backed DuckDB**

Buat file test `lib/__tests__/duckdb-scale.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDuckDBStats, queryDuckDB } from '../duckdb';

describe('DuckDB Scaled Engine', () => {
  it('should report persistent configuration and memory limits', async () => {
    const stats = await getDuckDBStats();
    expect(stats).toBeDefined();
    expect(stats.maxMemory).toBeDefined();
    expect(stats.tempDir).toBeDefined();
  });

  it('should execute basic queries with disk temporary configuration enabled', async () => {
    const rows = await queryDuckDB('SELECT 100 AS scale_value;');
    expect(rows).toEqual([{ scale_value: 100 }]);
  });
});
```

- [x] **Step 2: Jalankan test untuk memverifikasi kegagalan awal**

Run: `npx vitest run lib/__tests__/duckdb-scale.test.ts`
Expected: FAIL karena `getDuckDBStats` belum didefinisikan.

- [x] **Step 3: Implementasi konfigurasi disk-backed dan spilling pada lib/duckdb.ts**

Perbarui `lib/duckdb.ts` untuk membuat direktori `/app/data/duckdb_temp` jika belum ada (menggunakan `fs.mkdirSync`), menggunakan path database persistent (fallback ke `:memory:` saat mode test), dan mengeset:
```typescript
const tempDir = process.env.DUCKDB_TEMP_DIR || './data/duckdb_temp';
const dbPath = process.env.NODE_ENV === 'test' ? ':memory:' : (process.env.DUCKDB_PATH || './data/gaungnusa.duckdb');
const maxMemory = process.env.DUCKDB_MAX_MEMORY || '4GB';
const threads = process.env.DUCKDB_THREADS || '4';

// Eksekusi konfigurasi optimasi skala 10GB+
db.all(`
  SET temp_directory = '${tempDir}';
  SET max_memory = '${maxMemory}';
  SET threads = ${threads};
  SET preserve_insertion_order = false;
`, (err) => { ... });
```
Sediakan juga fungsi export `getDuckDBStats()`.

- [x] **Step 4: Jalankan test kembali untuk memverifikasi kelulusan**

Run: `npx vitest run lib/__tests__/duckdb-scale.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add lib/duckdb.ts lib/__tests__/duckdb-scale.test.ts
git commit -m "feat(engine): configure duckdb disk-backed persistence and out-of-core spilling for 10gb scale"
```

---

### Task 3: Streaming Ingestion Buffer & MinIO Micro-Batching

**Files:**
- Create: `lib/streaming-buffer.ts`
- Create: `app/api/sources/stream-ingest/route.ts`
- Test: `lib/__tests__/streaming-buffer.test.ts`

**Interfaces:**
- Consumes: JSON event objects `{ event: string, source: string, payload: Record<string, any>, timestamp?: string }`
- Produces: `ingestStreamEvent(event: any): Promise<{ buffered: number, flushed: boolean }>`, `flushStreamBuffer(): Promise<{ flushedCount: number, s3Path?: string }>`

- [x] **Step 1: Tulis unit test untuk streaming buffer engine**

Buat file `lib/__tests__/streaming-buffer.test.ts`:
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ingestStreamEvent, getStreamBufferStatus, clearStreamBuffer } from '../streaming-buffer';

describe('Streaming Micro-Batch Buffer', () => {
  beforeEach(() => {
    clearStreamBuffer();
  });

  it('should accept incoming event and update buffer status', async () => {
    const result = await ingestStreamEvent({
      event: 'ORDER_CREATED',
      source: 'api_gateway',
      payload: { order_id: 'ORD-991', amount: 50000 },
    });

    expect(result.buffered).toBe(1);
    const status = getStreamBufferStatus();
    expect(status.queueLength).toBe(1);
    expect(status.totalIngested).toBeGreaterThanOrEqual(1);
  });
});
```

- [x] **Step 2: Jalankan test untuk memverifikasi kegagalan awal**

Run: `npx vitest run lib/__tests__/streaming-buffer.test.ts`
Expected: FAIL karena modul belum dibuat.

- [x] **Step 3: Implementasikan lib/streaming-buffer.ts dan endpoint Ingestion**

1. Buat `lib/streaming-buffer.ts`:
   - Menyimpan antrean memori sementara `streamQueue`.
   - Timer otomatis (`setInterval`) setiap `STREAM_FLUSH_INTERVAL_MS` (5000ms) untuk mengalirkan batch ke MinIO S3 Parquet menggunakan DuckDB `COPY (...) TO 's3://gaungnusa-bronze/streaming/...'`.
   - Jika antrean mencapai `STREAM_FLUSH_MAX_RECORDS` (5000), langsung trigger flush tanpa menunggu timer.
2. Buat `app/api/sources/stream-ingest/route.ts`:
   - Endpoint `POST`: Menerima payload JSON, validasi format, panggil `ingestStreamEvent()`, dan return HTTP 200 dengan status buffer dan waktu ingest.

- [x] **Step 4: Jalankan test unit untuk verifikasi PASS**

Run: `npx vitest run lib/__tests__/streaming-buffer.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add lib/streaming-buffer.ts app/api/sources/stream-ingest/route.ts lib/__tests__/streaming-buffer.test.ts
git commit -m "feat(streaming): implement micro-batch buffer and http stream-ingest route"
```

---

### Task 4: WebSocket Real-Time Event Bus & Telemetry Broadcaster

**Files:**
- Create: `lib/stream-bus.ts`
- Create: `app/api/stream/route.ts`
- Test: `lib/__tests__/stream-bus.test.ts`

**Interfaces:**
- Consumes: Pipeline runs, buffer metrics, data alerts
- Produces: `broadcastStreamEvent(channel: string, data: any): void`, `getStreamTelemetry(): StreamTelemetry`

- [x] **Step 1: Tulis unit test untuk stream broadcaster**

Buat file `lib/__tests__/stream-bus.test.ts`:
```typescript
import { describe, it, expect, vi } from 'vitest';
import { broadcastStreamEvent, registerStreamSubscriber, getStreamTelemetry } from '../stream-bus';

describe('Stream Event Broadcaster', () => {
  it('should deliver message to subscribers on specific channel', () => {
    const subscriber = vi.fn();
    const unsubscribe = registerStreamSubscriber('alerts', subscriber);

    broadcastStreamEvent('alerts', { severity: 'WARN', message: 'High memory usage' });

    expect(subscriber).toHaveBeenCalledWith({ severity: 'WARN', message: 'High memory usage' });
    unsubscribe();
  });

  it('should compute real-time telemetry metrics', () => {
    const telemetry = getStreamTelemetry();
    expect(telemetry).toHaveProperty('eventsPerSecond');
    expect(telemetry).toHaveProperty('activeSubscribers');
    expect(telemetry).toHaveProperty('uptimeSeconds');
  });
});
```

- [x] **Step 2: Jalankan test untuk memverifikasi fail**

Run: `npx vitest run lib/__tests__/stream-bus.test.ts`
Expected: FAIL karena `lib/stream-bus.ts` belum ada.

- [x] **Step 3: Implementasikan lib/stream-bus.ts dan WebSocket Handler**

Buat `lib/stream-bus.ts`:
- Mengelola subscription set untuk channel (`telemetry`, `pipeline-events`, `stream-ingest`, `alerts`).
- Menghitung statistik rolling throughput Events-Per-Second (EPS).
- Mengintegrasikan WebSocket connection handler di `app/api/stream/route.ts` (menggunakan `ws` package) dengan mekanisme ping/pong heartbeat.

- [x] **Step 4: Jalankan test untuk memverifikasi kelulusan**

Run: `npx vitest run lib/__tests__/stream-bus.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add lib/stream-bus.ts app/api/stream/route.ts lib/__tests__/stream-bus.test.ts
git commit -m "feat(streaming): implement realtime websocket event broadcaster and telemetry engine"
```

---

### Task 5: Ant Design Theme Provider & Master ProLayout

**Files:**
- Create: `lib/antd-theme.ts`
- Create: `components/AntdRegistry.tsx`
- Create: `components/EnterpriseLayout.tsx`
- Modify: `app/(app)/layout.tsx`

**Interfaces:**
- Consumes: Ant Design components & icons
- Produces: Global Dark Slate Gold UI Theme, responsive Enterprise ProLayout dengan sidebar terpadu

- [x] **Step 1: Tulis konfigurasi tema Ant Design di lib/antd-theme.ts**

Buat konfigurasi tema yang mempertahankan identitas visual GaungNusa:
```typescript
import { ThemeConfig, theme } from 'antd';

export const enterpriseDarkTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#D4A853', // Warm Gold GaungNusa
    colorInfo: '#60A5FA',
    colorSuccess: '#34D399',
    colorWarning: '#FBBF24',
    colorError: '#F87171',
    colorBgBase: '#0F1117',
    colorBgContainer: '#161922',
    colorBgElevated: '#1E222D',
    colorBorder: 'rgba(212, 168, 83, 0.15)',
    borderRadius: 6,
    fontFamily: 'var(--font-body), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  components: {
    Menu: {
      darkItemBg: '#161922',
      darkItemSelectedBg: 'rgba(212, 168, 83, 0.12)',
      darkItemSelectedColor: '#D4A853',
    },
    Table: {
      colorBgContainer: '#161922',
      headerBg: '#1A1E29',
    },
  },
};
```

- [x] **Step 2: Buat Next.js AntdRegistry di components/AntdRegistry.tsx**

Gunakan `@ant-design/nextjs-registry` untuk memastikan zero-FOUC (Flash of Unstyled Content) saat server-side rendering pada Next.js 16.

- [x] **Step 3: Buat EnterpriseLayout berbasis ProLayout**

Buat `components/EnterpriseLayout.tsx`:
- Menggunakan `ProLayout` dari `@ant-design/pro-components`.
- Integrasi menu: Dashboard, Sources, Pipelines, Lakehouse, Streaming Monitor, Health Monitor, Lineage, Reverse ETL, Tanya Data.
- Header bar memuat Logo Emblem, Badge Tenant, tombol shortcut `Ctrl+K` untuk Command Palette, lonceng notifikasi live, dan User Avatar dropdown.

- [x] **Step 4: Update app/(app)/layout.tsx**

Integrasikan `AntdRegistry`, `ConfigProvider` dengan `enterpriseDarkTheme`, dan `EnterpriseLayout` menggantikan layout sidebar lama.

- [x] **Step 5: Verifikasi render dan commit**

Jalankan test suite atau verifikasi build untuk memastikan tidak ada error syntax.
```bash
git add lib/antd-theme.ts components/AntdRegistry.tsx components/EnterpriseLayout.tsx app/(app)/layout.tsx
git commit -m "feat(ui): implement enterprise antd theme provider and master prolayout"
```

---

### Task 6: Command Palette (Ctrl+K) & Global Notification Drawer

**Files:**
- Create: `components/CommandPalette.tsx`
- Create: `components/NotificationCenter.tsx`
- Modify: `components/EnterpriseLayout.tsx`

**Interfaces:**
- Consumes: Web navigation targets, WebSocket channel `alerts`
- Produces: Global keyboard shortcut modal (`Ctrl+K`/`Cmd+K`) dan Drawer Notifikasi Real-time

- [x] **Step 1: Implementasi CommandPalette.tsx**

Buat modal pencarian cepat:
- Listen event `keydown`: `(e.key === 'k' && (e.metaKey || e.ctrlKey))`.
- Pencarian instan halaman: Dashboard, Streaming Monitor, Lakehouse Tables, Data Sources, Pipelines.
- Aksi instan: "Create Pipeline", "Ingest Stream", "Clear DuckDB Cache".

- [x] **Step 2: Implementasi NotificationCenter.tsx**

Buat drawer sisi kanan:
- Terhubung secara otomatis ke WebSocket channel `alerts` dan `pipeline-events`.
- Menampilkan status badge warna (Merah = Error, Kuning = Warning, Hijau = Success).
- Menyimpan history notifikasi di state dengan tombol "Mark All as Read" & "Clear History".

- [x] **Step 3: Hubungkan ke EnterpriseLayout**

Pasang icon bell notifikasi dengan badge unread count di header bar, dan tombol bantuan `Ctrl+K`.

- [x] **Step 4: Commit**

```bash
git add components/CommandPalette.tsx components/NotificationCenter.tsx components/EnterpriseLayout.tsx
git commit -m "feat(ui): implement command palette (ctrl+k) and live notification center drawer"
```

---

### Task 7: Halaman Baru: Real-Time Streaming Monitor (/streaming)

**Files:**
- Create: `app/(app)/streaming/page.tsx`
- Test: `lib/__tests__/streaming-page.test.ts` (opsional / route verification)

**Interfaces:**
- Consumes: `/api/stream` WebSocket telemetry & live events
- Produces: Live EPS Gauge, Buffer Queue Count, Parquet Flush Status, Real-Time Ingest Ticker Table

- [x] **Step 1: Buat halaman Streaming Monitor app/(app)/streaming/page.tsx**

Implementasikan halaman menggunakan komponen Ant Design Pro:
1. `ProCard.Group`:
   - **Throughput Real-time**: Events Per Second (EPS) dengan status live dot hijau.
   - **Buffer In-Memory**: Jumlah baris yang sedang menunggu di-flush ke MinIO Parquet.
   - **Flush Frequency**: Total file Parquet batch yang berhasil dibuat hari ini.
   - **WebSocket Clients**: Jumlah subscriber yang sedang terhubung.
2. Grafik Line/Area live: Menampilkan riwayat throughput 60 detik terakhir.
3. Live Feed Ingest Table (`ProTable`): Menampilkan baris data mentah yang baru masuk secara real-time dengan tombol "Pause Stream / Resume Stream".

- [x] **Step 2: Tambahkan aksi simulasi "Test Event Injection"**

Sediakan tombol "Send Test Stream Event" pada halaman untuk memudahkan pengguna menguji alur ingestion seketika.

- [x] **Step 3: Verifikasi build halaman**

Jalankan `npm run build` atau periksa route via test suite.

- [x] **Step 4: Commit**

```bash
git add app/\(app\)/streaming/page.tsx
git commit -m "feat(ui): build real-time streaming monitor page with live charts and event ticker"
```

---

### Task 8: Halaman Baru: System & DuckDB Engine Health Monitor (/health-monitor)

**Files:**
- Create: `app/api/health-monitor/route.ts`
- Create: `app/(app)/health-monitor/page.tsx`

**Interfaces:**
- Consumes: DuckDB statistics, MinIO bucket sizes, disk space usage
- Produces: Visual Health Dashboard & Disk Spill Maintenance Action

- [x] **Step 1: Buat API Endpoint app/api/health-monitor/route.ts**

Mengembalikan informasi:
- DuckDB Memory allocation & Temp Spill Directory size (`/app/data/duckdb_temp`).
- MinIO Bucket Object counts (Bronze, Silver, Gold).
- PostgreSQL connection state.
- Disk usage VPS (free vs used space).

- [x] **Step 2: Buat Halaman Health Monitor app/(app)/health-monitor/page.tsx**

Menggunakan `ProCard` dan Ant Design `Progress` gauges:
- **DuckDB Engine Status**: Mode (Disk-Backed Persistent), Memory Limit (4GB), Out-of-Core Spill Health.
- **Storage Metrics**: Persentase kapasitas disk terpakai.
- **Maintenance Actions**: Tombol "Clear DuckDB Temp Spill" dan "Trigger MinIO Garbage Collection".

- [x] **Step 3: Commit**

```bash
git add app/api/health-monitor/route.ts app/\(app\)/health-monitor/page.tsx
git commit -m "feat(ui): implement system and duckdb engine health monitor page"
```

---

### Task 9: Migrasi Data Sources, Pipelines, dan Lakehouse Explorer ke ProTable

**Files:**
- Modify: `app/(app)/sources/page.tsx`
- Modify: `app/(app)/pipelines/page.tsx`
- Modify: `app/(app)/lakehouse/page.tsx`

**Interfaces:**
- Consumes: Existing REST APIs (`/api/sources`, `/api/pipelines`, `/api/lakehouse`)
- Produces: Enterprise `ProTable` interface dengan sorting, advanced filtering, column selector, density toggle, dan export tools

- [x] **Step 1: Migrasi app/(app)/sources/page.tsx ke ProTable**

Gantikan implementasi tabel manual dengan `ProTable<DataSource>`:
- Kolom: Name, Type (Badge), Status, Rows, Size, Last Sync, Actions.
- Search bar terintegrasi, filter dropdown tipe sumber (CSV, Excel, API, Database).
- Tombol action: "New Source", "Sync Now", "Delete".

- [x] **Step 2: Migrasi app/(app)/pipelines/page.tsx ke ProTable**

Gantikan implementasi tabel manual dengan `ProTable<Pipeline>`:
- Kolom: Pipeline Name, Steps Count, Schedule (Cron), Last Run Status (AntD Tag), Duration, Actions.
- Quick trigger: "Run Pipeline" langsung dari baris tabel.

- [x] **Step 3: Migrasi app/(app)/lakehouse/page.tsx ke ProTable**

Integrasikan tab Bronze, Silver, dan Gold menggunakan Ant Design `Tabs` + `ProTable`:
- Kolom: Table Name, Layer, Row Count, Size, Quality Score (Badge persentase), Last Modified.
- Action: "Preview Table", "Run Analytics Query", "Data Lineage Shortcut".

- [x] **Step 4: Commit**

```bash
git add app/\(app\)/sources/page.tsx app/\(app\)/pipelines/page.tsx app/\(app\)/lakehouse/page.tsx
git commit -m "refactor(ui): migrate sources, pipelines, and lakehouse explorer to antd protable"
```

---

### Task 10: Migrasi Tanya Data AI, Reverse ETL, dan Lineage Canvas

**Files:**
- Modify: `app/(app)/tanya-data/page.tsx`
- Modify: `app/(app)/reverse-etl/page.tsx`
- Modify: `app/(app)/lineage/page.tsx`

**Interfaces:**
- Mengadopsi styling Ant Design Pro yang konsisten di modul-modul lanjutan

- [x] **Step 1: Poles Tanya Data AI (app/(app)/tanya-data/page.tsx)**

Gunakan Ant Design Card dan Typography untuk hasil query, format query SQL dalam AntD Code Block, dan render hasil tabel menggunakan Ant Design Table.

- [x] **Step 2: Poles Reverse ETL (app/(app)/reverse-etl/page.tsx)**

Gunakan `ProTable` untuk daftar destinasi push (Webhook, Google Sheets, S3) dan riwayat push logs (`ReverseEtlLog`).

- [x] **Step 3: Poles Data Lineage (app/(app)/lineage/page.tsx)**

Bungkus visual canvas lineage dengan toolbar Ant Design (Zoom, Reset, Filter Layer Bronze/Silver/Gold).

- [x] **Step 4: Commit**

```bash
git add app/\(app\)/tanya-data/page.tsx app/\(app\)/reverse-etl/page.tsx app/\(app\)/lineage/page.tsx
git commit -m "refactor(ui): modernize tanya-data, reverse-etl, and lineage canvas with antd components"
```

---

### Task 11: End-to-End Verification & 10GB Scalability Query Simulation

**Files:**
- Create: `scratch/simulate_10gb_scale.ts`
- Run: Vitest suite & Next.js production build

- [x] **Step 1: Jalankan simulasi test query skala 10GB dengan DuckDB disk-spill**

Buat script verifikasi di `scratch/simulate_10gb_scale.ts` yang mengeksekusi query agregasi jutaan baris sintetis melalui DuckDB untuk memverifikasi bahwa out-of-core memory limit (4GB) dan temp directory disk-spilling bekerja tanpa memicu OOM crash.

- [x] **Step 2: Jalankan seluruh test suite Vitest**

Run: `npm run test:run`
Expected: Seluruh test suite (lama dan baru) PASS.

- [x] **Step 3: Jalankan Next.js build verification**

Run: `npm run build`
Expected: Build production Next.js selesai sukses tanpa type error atau missing export.

- [x] **Step 4: Final verification commit**

```bash
git add .
git commit -m "test: verify 10gb scalability engine, streaming bus, and antd pro enterprise UI"
```
