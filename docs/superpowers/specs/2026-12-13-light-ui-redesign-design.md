# Spesifikasi Desain Arsitektural: Redesain Penuh UI/UX GaungNusa — "Nusantara Editorial Warm Light" (100% Pure Light)

- **Tanggal Dokumen:** 13 Desember 2026
- **Status:** Menunggu Review Akhir Pengguna (*Pending User Spec Approval*)
- **Klasifikasi:** Arsitektural (Design System, App Shell, Ant Design Pro Bridge, Kanvas Studio, & 26 Halaman Aplikasi)
- **Arah Estetika:** *Nusantara Editorial Warm Light* — **Opsi C: Hybrid Editorial + Studio Canvas**

---

## 1. Latar Belakang & Tujuan

Antarmuka GaungNusa saat ini mengalami fragmentasi visual akibat koeksistensi dua sistem tema gelap yang bertabrakan:
1. **818 pemakaian variabel CSS hangat** (`#0d0d0c` / `#151412` *warm charcoal* di `app/globals.css`).
2. **83 pemakaian warna gelap *hardcoded* biru-slate dingin** (`#0F1117` / `#161922` / `theme.darkAlgorithm`) yang tersebar di 19 file (`components/EnterpriseLayout.tsx`, `lib/antd-theme.ts`, `pipelines/new/page.tsx`, `streaming/page.tsx`, `health-monitor/page.tsx`, dll.), ditambah atribut `<html className="dark">` di `app/layout.tsx`.
3. **Beban kognitif navigasi**: 11 menu utama disajikan dalam satu daftar rata (*flat list*) tanpa hierarki alur kerja.

**Tujuan Redesain:**
Mentransformasi 100% antarmuka GaungNusa (tanpa menyisakan mode gelap) menjadi ruang kerja **Nusantara Editorial Warm Light** yang nyaman dipandang berjam-jam oleh analis data, memiliki kontras tipografi tajam berstandar **WCAG AA/AAA**, menyatukan seluruh komponen ke satu sumber kebenaran token (*Single Source of Truth*), merestrukturisasi navigasi ke 4 kelompok alur kerja, serta menghadirkan pengalaman **Hybrid Canvas** (*Editorial Full-Bleed* untuk tabel/analitik dan *Dotted White Studio Canvas* untuk perancangan pipeline/lineage/dashboard).

---

## 2. Sistem Token Desain & Jembatan Ant Design Pro

### 2.1 Token Warna Dasar & Semantik (`app/globals.css`)

Seluruh komponen wajib merujuk ke CSS Custom Properties di `:root` (tanpa nilai hex gelap *hardcoded* di file `.tsx`):

| Token CSS | Nilai Hex / RGBA | Kontras vs Latar | Peruntukan Utama |
| :--- | :--- | :---: | :--- |
| `--bg-root` | `#FAF8F5` | — | Kanvas dasar aplikasi (*Warm Alabaster*, anti-silau) |
| `--bg-sidebar` | `#F4F0E8` | — | Permukaan Sidebar kiri & header tabel (*Warm Stone*) |
| `--bg-surface` | `#FFFFFF` | — | Kartu KPI, kontainer `ProTable`, kanvas studio, modal, drawer |
| `--bg-elevated` | `#FFFFFF` | — | Popover, dropdown, Command Palette (dengan `--shadow-elevated`) |
| `--bg-subtle` | `#EFECE4` | — | Input *search pill*, blok kode SQL, baris tabel *hover* aktif |
| `--bg-overlay` | `rgba(28, 27, 24, 0.35)` | — | Backdrop modal & drawer lembut |
| `--border-subtle` | `#EAE5DA` | — | Garis *hairline* `1px` pemisah kartu, tabel, dan sidebar |
| `--border-default` | `#DDD6C7` | — | Border input form, tombol sekunder, dan *dot grid* kanvas studio |
| `--border-strong` | `#C7BFA9` | — | Fokus hover border & garis pembagi aktif |
| `--text-primary` | `#1C1B18` | **15.4 : 1** (AAA) | Judul utama, angka metrik, isi sel tabel utama |
| `--text-secondary` | `#57534A` | **7.2 : 1** (AAA) | Subjudul, label form, header kolom tabel, item menu non-aktif |
| `--text-muted` | `#857F72` | **4.6 : 1** (AA) | Metadata waktu, placeholder, caption sekunder |
| `--emerald-700` | `#0D5C46` | **7.8 : 1** (AAA) | **Warna Primer Brand**: CTA utama, teks/ikon menu aktif, indikator fokus |
| `--emerald-600` | `#127358` | **5.6 : 1** (AA) | State *hover* tombol primer & garis seri utama grafik |
| `--emerald-tint` | `#E6F2EE` | — | Latar *pill* menu aktif, badge status sehat/aktif |
| `--gold-700` | `#8F5B14` | **5.9 : 1** (AA) | Teks/ikon aksen *Burnished Batik Gold* & tier **GOLD** |
| `--gold-500` | `#C4841D` | **3.3 : 1** (Grafis) | Garis grafik seri ke-2, ikon bintang/emblem, border highlight |
| `--gold-tint` | `#FCF5E3` | — | Latar badge tier **GOLD** & highlight informasi premium |
| `--bronze-700` | `#9E472A` | **6.1 : 1** (AA) | Teks/ikon tier **BRONZE** & indikator *quarantine/warning* hangat |
| `--bronze-tint` | `#FDF0EB` | — | Latar badge tier **BRONZE** |
| `--silver-700` | `#3F4E63` | **8.4 : 1** (AAA) | Teks/ikon tier **SILVER** |
| `--silver-tint` | `#EEF2F6` | — | Latar badge tier **SILVER** |
| `--danger-700` | `#B42318` | **6.4 : 1** (AA) | Status gagal (`FAILED`), aksi hapus, pesan error validasi |
| `--danger-tint` | `#FEF3F2` | — | Latar alert/badge error |

**Bayangan (*Warm Layered Shadows*):**
- `--shadow-card`: `0 1px 2px rgba(28, 27, 24, 0.04), 0 2px 8px rgba(28, 27, 24, 0.03)`
- `--shadow-elevated`: `0 4px 12px rgba(28, 27, 24, 0.08), 0 16px 32px rgba(28, 27, 24, 0.06)`

### 2.2 Tipografi & Skala Hirarki

- **Display / Editorial Heading (`--font-display`)**: `'Newsreader', Georgia, serif`
  - Judul Halaman Utama: `clamp(26px, 3vw, 34px)`, `font-weight: 500`, `letter-spacing: -0.015em`, warna `var(--text-primary)`.
  - Angka KPI Utama: `28px–36px`, `font-weight: 500`, `font-variant-numeric: tabular-nums`.
- **UI & Body (`--font-body`)**: `'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif`
  - Body default: `14px`, `font-weight: 400` (menggantikan `font-weight: 300` pada tema gelap lama agar keterbacaan di latar terang optimal), `line-height: 1.55`.
  - Label Seksi Sidebar: `11px`, `font-weight: 600`, `letter-spacing: 0.08em`, `text-transform: uppercase`, warna `var(--text-muted)`.
- **Kode, SQL & Skema (`--font-mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace` (`12.5px`, `tabular-nums`).

### 2.3 Konfigurasi Ant Design Pro (`lib/antd-theme.ts`)

Mengganti `enterpriseDarkTheme` (`theme.darkAlgorithm`) menjadi `enterpriseLightTheme` (`theme.defaultAlgorithm`) — tetap mengekspor alias `enterpriseDarkTheme = enterpriseLightTheme` sementara jika diperlukan selama kompilasi transisi, lalu menghapus semua referensi nama lama:
- `algorithm`: `theme.defaultAlgorithm`
- `token`:
  - `colorPrimary`: `"#0D5C46"`
  - `colorInfo`: `"#0D5C46"`
  - `colorSuccess`: `"#15803D"`
  - `colorWarning`: `"#B45309"`
  - `colorError`: `"#B42318"`
  - `colorBgBase`: `"#FAF8F5"`
  - `colorBgLayout`: `"#FAF8F5"`
  - `colorBgContainer`: `"#FFFFFF"`
  - `colorBgElevated`: `"#FFFFFF"`
  - `colorBorder`: `"#EAE5DA"`
  - `colorBorderSecondary`: `"#EFECE4"`
  - `colorText`: `"#1C1B18"`
  - `colorTextSecondary`: `"#57534A"`
  - `colorTextTertiary`: `"#857F72"`
  - `borderRadius`: `8`
- `components`:
  - `Menu`: `itemBg: "transparent"`, `itemColor: "#57534A"`, `itemHoverBg: "#EAE5DA80"`, `itemSelectedBg: "#E6F2EE"`, `itemSelectedColor: "#0D5C46"`.
  - `Table`: `headerBg: "#F4F0E8"`, `headerColor: "#57534A"`, `rowHoverBg: "#FAF8F5"`, `borderColor: "#EAE5DA"`.
  - `Card`: `colorBgContainer: "#FFFFFF"`, `colorBorderSecondary: "#EAE5DA"`.
  - `Modal` & `Drawer`: `contentBg: "#FFFFFF"`, `headerBg: "#FFFFFF"`.

### 2.4 Root Layout (`app/layout.tsx`)

- Hapus `className="dark"` pada elemen `<html lang="id">`.
- Ubah style selection menjadi `selection:bg-[#E6F2EE] selection:text-[#0D5C46]`.
- Ganti *ambient dark glow* menjadi *subtle warm paper wash* yang sangat halus (`rgba(212, 168, 83, 0.05)` & `rgba(13, 92, 70, 0.03)`) dan pindahkan `AntdRegistry` ke level root bila diperlukan agar halaman publik & auth ikut menikmati token Ant Design yang konsisten.

---

## 3. Arsitektur App Shell Hybrid & Struktur Navigasi

### 3.1 Empat Kelompok Navigasi Sidebar (`components/EnterpriseLayout.tsx`)

Sidebar berlatar `--bg-sidebar` (`#F4F0E8`), lebar `248px` (dapat dilipat ke `68px`), menggunakan `mode="inline"` dengan `theme="light"` (menghapus `theme="dark"`):

1. **RINGKASAN**
   - `Dashboard` (`/dashboard`)
2. **REKAYASA DATA**
   - `Data Sources` (`/sources`)
   - `ETL Pipelines` (`/pipelines`)
   - `Streaming Monitor` (`/streaming` — disertai dot hijau berdenyut halus)
3. **LAKEHOUSE & TATA KELOLA**
   - `Lakehouse Explorer` (`/lakehouse`)
   - `Data Lineage` (`/lineage`)
   - `Engine Health` (`/health-monitor`)
4. **ANALITIK & AI**
   - `Visual Builder` (`/dashboards`)
   - `Tanya Data AI` (`/tanya-data`)
   - `Reverse ETL` (`/reverse-etl`)
- **Area Bawah Sidebar**: `Settings` (`/settings` — tampil untuk `ADMIN`), ringkasan workspace `TenantSelector`, serta tombol lipat sidebar.
- **Pembersihan Kode Lama**: Komponen `components/Sidebar.tsx` dan `components/SidebarProvider.tsx` yang merupakan warisan pra-`EnterpriseLayout` diverifikasi keterpakaiannya dan dipensiunkan/diselaraskan agar tidak ada dua definisi navigasi berbeda.

### 3.2 Top Header Bar (`56px`, Sticky)

- Latar `rgba(250, 248, 245, 0.88)` dengan `backdrop-filter: blur(10px)` dan `border-bottom: 1px solid var(--border-subtle)`.
- **Sisi Kiri**: Komponen Breadcrumb otomatis berbasis segmen URL (contoh: `Rekayasa Data / ETL Pipelines / Buat Pipeline`).
- **Sisi Kanan**:
  1. **Search Pill (`CommandPalette` Launcher)**: Latar `#EFECE4`, border `#DDD6C7`, teks `#57534A`, badge `<kbd>Ctrl+K</kbd>` putih `#FFFFFF`.
  2. **Status Engine Pill**: `DuckDB 10GB+ Aktif` dengan latar `#E6F2EE`, teks `#0D5C46`, border `#BCE3D6`.
  3. **AI Copilot Trigger**: Tombol ikon bersih untuk membuka/menutup `ChatPanel` tanpa menutupi konten bawah secara permanen.
  4. **Notification Bell (`NotificationCenter`)**: Membuka Drawer terang di sisi kanan.
  5. **Avatar Pengguna**: Avatar berlatar `#0D5C46` dengan inisial putih `#FFFFFF` dan dropdown profil/logout terang.

### 3.3 Logika Hybrid Canvas (`editorial` vs `studio`)

`EnterpriseLayout` mendeteksi rute aktif secara otomatis:

- **Rute Mode `studio` (`isStudioRoute`)**:
  - `/pipelines/new`
  - `/pipelines/[id]`
  - `/lineage`
  - `/dashboards/new`
  - `/dashboards/[id]` *(kecuali `/print`)*
  - **Perilaku Layout**: `<Content>` menggunakan `padding: 0`, `height: calc(100vh - 56px)`, `overflow: hidden` (atau terkendali per-panel), latar putih `#FFFFFF` dengan CSS radial dot pattern (`radial-gradient(#DDD6C7 1px, transparent 1px)` berukuran `20px 20px`), *top studio toolbar* setinggi `52px`, dan *Right Inspector Panel* (`340px–380px`) berlatar `#FAF8F5` dengan border kiri `1px solid #EAE5DA`.
- **Rute Mode `editorial` (Seluruh halaman `(app)` lainnya)**:
  - **Perilaku Layout**: `<Content>` menggunakan latar `#FAF8F5`, `padding: 28px 36px` (responsif `16px` di mobile), kontainer tengah `max-width: 1400px`, dengan ritme vertikal lega antar-seksi (`28px–32px`).

---

## 4. Spesifikasi Komponen & Inventaris 26 Halaman

### 4.1 Standar Komponen Bersama (`components/`)

1. **`CommandPalette.tsx`**: Modal putih `#FFFFFF` berbayang lembut, input pencarian berikon Emerald, grup hasil pencarian terfilter cepat dengan highlight baris aktif `#E6F2EE`.
2. **`NotificationCenter.tsx`**: Drawer putih bersih dengan kartu event berbingkai `#EAE5DA`, ikon warna semantik terang, dan tombol bersihkan notifikasi.
3. **`DataQualityBadge.tsx` & `StepIcon.tsx`**: Disesuaikan ke token terang (`--emerald-tint`, `--gold-tint`, `--bronze-tint`, `--silver-tint`) dengan kontras teks minimum `4.5:1`.
4. **`charts.tsx` & Grafik Recharts**:
   - Urutan palet seri standar (`GAUNG_CHART_COLORS`): `["#0D5C46", "#C4841D", "#B85C3A", "#3F4E63", "#2A7B6F", "#8C5E3C"]`.
   - Sumbu X/Y: warna teks `#857F72`, `fontSize: 12`, `CartesianGrid` dengan `stroke="#EAE5DA"` dan `strokeDasharray="3 3"`.
   - Tooltip: latar `#FFFFFF`, border `1px solid #DDD6C7`, shadow `var(--shadow-elevated)`, teks `#1C1B18`.
5. **`ChatPanel.tsx` (AI Copilot Floating/Drawer)**: Panel asisten bergaya *editorial research drawer* putih hangat, pesan pengguna berlatar `#E6F2EE` (`#0D5C46`), balasan AI berlatar `#FAF8F5` dengan tabel markdown terang dan blok SQL `#F4F0E8`.
6. **`ErrorToast.tsx` & `ui/table.tsx`**: Toast berlatar putih dengan aksen garis kiri semantik (`4px solid #B42318` untuk error, `#0D5C46` untuk sukses); komponen tabel dasar memakai header `#F4F0E8`.

### 4.2 Pemetaan Lengkap 26 Halaman Aplikasi

#### Grup A — Wajah Publik, Autentikasi & Berbagi (7 Halaman + 1 Respon HTML)
1. **`app/page.tsx` (Landing Page Publik)**: Editorial terang berlatar `#FAF8F5`, navbar kaca terang (`rgba(250,248,245,0.88)`), hero *Newsreader* *"Data Mengalir, Insight Bergema"* dengan aksen *italic* Emerald `#0D5C46` & garis emas halus, diagram visual Medallion 3-Tier terang, showcase fitur, dan CTA `#0D5C46`.
2. **`app/login/page.tsx`**: Tata letak *split-screen* editorial (sisi kiri panel brand *Warm Stone* `#F4F0E8` menampilkan kutipan/arsitektur Medallion & emblem GaungNusa; sisi kanan form putih bersih `#FFFFFF`, tombol Google OAuth terang, toggle mata password, dan CTA Emerald).
3. **`app/register/page.tsx`**: Konsisten dengan *split-screen* Login.
4. **`app/forgot-password/page.tsx`** & **5. `app/reset-password/page.tsx`**: Kartu terpusat bersih di atas latar `#FAF8F5` dengan umpan balik status jelas.
5. *(Tambahan Integrasi)* **`app/api/auth/callback/google/route.ts`**: Layar transisi HTML inline diubah dari `#0d0d0c` / `#141412` ke `#FAF8F5` / `#FFFFFF` dengan spinner Emerald-Gold agar tidak terjadi kedipan hitam (*dark flash*) saat login Google.
6. **`app/share/[token]/page.tsx` (Public Shared Dashboard)**: Header publik bersih dengan badge *"Shared via GaungNusa Lakehouse"*, latar `#FAF8F5`, kartu widget `#FFFFFF` dengan palet grafik terang.
7. **`app/(app)/dashboards/[id]/print/page.tsx`**: Dioptimalkan untuk kertas cetak A4/Landscape putih bersih dengan kontras tinta tajam.

#### Grup B — Ruang Kerja Editorial & Analitik (14 Halaman — Mode `editorial`)
8. **`app/(app)/dashboard/page.tsx` (Dashboard Eksekutif)**: Sapaan serif *Newsreader* + tombol aksi cepat (`+ Buat Pipeline`, `Upload Source`), strip ringkasan **Medallion 3-Tier** (kartu putih Bronze, Silver, Gold dengan badge semantik kontras tinggi), diikuti layout asimetris 2 kolom (daftar Pipeline & aktivitas terbaru di kiri 65%, kartu cepat *Tanya Data AI* & ringkasan tata kelola di kanan 35%).
9. **`app/(app)/sources/page.tsx`**: `ProTable` sumber data terang dengan badge tipe konektor (CSV, Excel, Postgres, Google Sheets, API) dan filter status.
10. **`app/(app)/sources/new/page.tsx`**: Wizard pendaftaran sumber data dengan kartu pilihan konektor terang, zona *drag-and-drop upload* berbingkai putus-putus `#C7BFA9` (aktif `#0D5C46` / `#E6F2EE`), dan form kredensial DB/Sheets yang bersih.
11. **`app/(app)/sources/[id]/page.tsx`** & **12. `app/(app)/sources/[id]/edit/page.tsx`**: Pratinjau data sumber, metadata sinkronisasi, dan editor konfigurasi terang.
13. **`app/(app)/pipelines/page.tsx`**: Daftar pipeline `ProTable` dengan indikator jadwal cron, status run terakhir, dan tombol eksekusi cepat.
14. **`app/(app)/lakehouse/page.tsx`**: Penjelajah katalog tabel dengan tab filter tier (**Semua / Bronze / Silver / Gold**), kartu/tabel metadata menampilkan jumlah baris, ukuran, dan `DataQualityBadge`.
15. **`app/(app)/lakehouse/[layer]/[table]/page.tsx`**: Halaman detail tabel dengan tab *Pratinjau Data*, *Skema Kolom*, *Skor Kualitas 5-Dimensi*, dan tombol ekspor CSV/Parquet.
16. **`app/(app)/streaming/page.tsx`**: Menghapus seluruh 9 titik warna gelap `#0F1117`/`#161922`; menampilkan 4 kartu KPI telemetri live (EPS, WS Clients, Buffer Queue, Flush Count), grafik area throughput Emerald terang, dan *Live JSON Event Ticker* berlatar `#F4F0E8` monospasi yang mudah dibaca.
17. **`app/(app)/health-monitor/page.tsx`**: Menghapus seluruh 6 titik warna gelap; menampilkan indikator kesehatan PostgreSQL, DuckDB Spill Directory, MinIO Buckets, dan penggunaan memori sistem dalam meteran terang yang bersih.
18. **`app/(app)/reverse-etl/page.tsx`**: Tabel destinasi push outbound (Webhook, Google Sheets, S3), drawer riwayat log HTTP status, dan pemetaan kolom terang.
19. **`app/(app)/tanya-data/page.tsx`**: Studio AI Natural Language-to-SQL terang—panel katalog skema ringkas di sisi samping, kotak tanya editorial, chip saran prompt, kartu narasi eksekutif beraksen Emerald, grafik otomatis Recharts terang, dan tabel hasil + toggle inspeksi SQL `#F4F0E8`.
20. **`app/(app)/dashboards/page.tsx`**: Galeri koleksi dashboard analitik dengan pratinjau tipe widget, status berbagi publik, dan integrasi Metabase.
21. **`app/(app)/settings/page.tsx`**: Manajemen pengguna RBAC (`ADMIN`, `ANALYST`, `VIEWER`), profil tenant, dan log audit (`AuditLog`) dalam `ProTable` terang.

#### Grup C — Ruang Kerja Kanvas Interaktif (5 Halaman — Mode `studio`)
22. **`app/(app)/pipelines/new/page.tsx`** & **23. `app/(app)/pipelines/[id]/page.tsx`**:
    - **Modularisasi Terarah**: Memecah kode monolitik `pipelines/new/page.tsx` (122 KB, 22 titik hex gelap) menjadi sub-komponen terfokus di `components/pipeline/` (seperti `PipelineStudioToolbar`, `PipelineStepCanvas`, `StepConfigInspector`, `QuarantineBanner`) agar mudah dipelihara dan diuji.
    - **Visual**: Kanvas putih bertitik (`#FFFFFF` + dot `#DDD6C7`), kartu step putih berbayang halus dengan badge tier (**Bronze/Silver/Gold**), garis koneksi Emerald `#0D5C46`, panel inspektor kanan `#FAF8F5` untuk ekspresi formula, fuzzy join, & validasi, serta banner unduh baris karantina berwarna *Warm Terracotta* `#FDF0EB`.
24. **`app/(app)/lineage/page.tsx`**: Kanvas DAG silsilah data level-tabel dan level-kolom di atas *dotted white studio canvas*, node dikelompokkan dalam lajur vertikal Bronze → Silver → Gold yang terang dan tajam, dengan drawer analisis dampak (*Impact Analysis*) di kanan.
25. **`app/(app)/dashboards/new/page.tsx`** & **26. `app/(app)/dashboards/[id]/page.tsx`**: Kanvas *drag-and-drop* `react-grid-layout` di atas permukaan terang dengan *placeholder* drop Emerald lembut, toolbar pemilihan widget (Line, Bar, Pie, Area, KPI, Table, Text), dan panel konfigurasi sumbu/filter di kanan.

---

## 5. Penanganan Edge Cases, Error & Strategi Verifikasi

1. **Penanganan Empty, Loading & Error States**:
   - *Skeleton loader* diubah dari abu-abu gelap ke *shimmer* pasir hangat (`#EFECE4` → `#F7F5F0`).
   - *Empty states* pada Sources, Pipelines, Lakehouse, dan Dashboards menggunakan ilustrasi garis tipis Emerald-Gold dengan tombol CTA langsung ke aksi pembuatan pertama.
   - Pesan error validasi form & banner kegagalan pipeline menggunakan `--danger-tint` (`#FEF3F2`) dengan teks `--danger-700` (`#B42318`) yang tegas namun tidak merusak estetika hangat.
2. **Kriteria Lulus Verifikasi (*Definition of Done*)**:
   - **Zero Dark-Hex Audit**: Pemindaian otomatis regex terhadap `#0F1117`, `#161922`, `#0d0d0c`, `#151412`, `#141412`, `#1c1a17`, `#1E222D`, `darkAlgorithm`, `theme="dark"`, dan `className="dark"` pada `app/`, `components/`, dan `lib/` menghasilkan **0 temuan**.
   - **Type-Safety & Production Build**: `npm run build` selesai dengan kode keluar `0` tanpa error TypeScript maupun Next.js App Router.
   - **Automated Tests**: Seluruh suite unit test `npx vitest run` tetap lulus 100% (ditambah unit test konfigurasi token `enterpriseLightTheme`).
   - **Visual Browser Verification**: Pemeriksaan visual menyeluruh pada rute Landing, Login, Dashboard Eksekutif, Sources/Lakehouse `ProTable`, Pipeline Studio Canvas, Lineage DAG, Streaming Monitor, dan Tanya Data AI memastikan tidak ada teks putih-di-atas-putih (*invisible text*) atau kontras di bawah WCAG AA (`4.5:1`).
