import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Workflow,
  BarChart3,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  Server,
  Lock,
  Boxes,
  Activity,
  ChevronRight,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-(--bg-root) text-(--text-primary) selection:bg-(--emerald-tint) selection:text-(--emerald-700)">
      {/* ── Top Navigation Bar ── */}
      <header className="sticky top-0 z-50 border-b border-(--border-subtle) bg-[rgba(250,248,245,0.92)] backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          {/* Brand Logo */}
          <Link href="/" className="flex items-center gap-3 group">
            <img src="/logo-emblem.png" alt="" className="w-8 h-8 object-contain" />
            <div className="flex flex-col">
              <span
                className="text-base font-medium tracking-wide text-(--text-primary) group-hover:text-(--emerald-700) transition-colors"
                style={{ fontFamily: "var(--font-display)" }}
              >
                GaungNusa
              </span>
              <span className="text-xs font-mono tracking-widest text-(--text-muted) -mt-1 uppercase">
                Data Lakehouse
              </span>
            </div>
          </Link>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-8 text-xs font-medium text-(--text-secondary)">
            <a href="#architecture" className="hover:text-(--emerald-700) transition-colors">
              Arsitektur Medallion
            </a>
            <a href="#features" className="hover:text-(--emerald-700) transition-colors">
              Fitur Platform
            </a>
            <a href="#performance" className="hover:text-(--emerald-700) transition-colors">
              Performa DuckDB
            </a>
            <Link href="/login" className="hover:text-(--emerald-700) transition-colors">
              Dokumentasi
            </Link>
          </nav>

          {/* Action Button */}
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-xs font-medium text-(--text-secondary) hover:text-(--text-primary) px-3 py-2 transition-colors hidden sm:block"
            >
              Masuk
            </Link>
            <Link
              href="/login"
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-2 px-4 shadow-sm"
            >
              <span>Buka Platform</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      {/* ── Hero Section ── */}
      <section className="relative pt-20 pb-16 md:pt-28 md:pb-24 px-6 overflow-hidden">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          {/* Subtle Top Status Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) text-xs font-mono tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-(--emerald-700) animate-pulse" />
            <span>GAUNGNUSA DATA LAKEHOUSE &bull; MEDALLION 3-TIER</span>
          </div>

          {/* Editorial Display Heading */}
          <h1
            className="text-4xl sm:text-6xl md:text-7xl font-normal tracking-tight text-(--text-primary) leading-[1.12]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Data Mengalir,<br />
            <span className="italic text-(--emerald-700)">Insight Bergema.</span>
          </h1>

          {/* Value Proposition */}
          <p className="text-base sm:text-lg text-(--text-secondary) max-w-2xl mx-auto leading-relaxed">
            Platform data engineering &amp; lakehouse modern yang mengorkestrasi alur data dari berbagai
            sumber mentah ke dalam arsitektur Medallion terstruktur. Dioptimalkan dengan mesin analitik
            kolumnar DuckDB berkecepatan tinggi.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
            <Link
              href="/login"
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-3 px-6 w-full sm:w-auto shadow-sm"
            >
              <span>Mulai Bangun Pipeline</span>
              <ArrowRight size={14} />
            </Link>
            <a
              href="#architecture"
              className="btn btn-secondary text-xs uppercase tracking-wider font-medium py-3 px-6 w-full sm:w-auto"
            >
              <span>Pelajari Arsitektur</span>
              <ChevronRight size={14} />
            </a>
          </div>

          {/* Social Proof / Metrics Mini Strip */}
          <div className="pt-10 flex flex-wrap items-center justify-center gap-8 text-xs font-mono text-(--text-muted)">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-(--emerald-700)" />
              <span>Embedded DuckDB Engine</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-(--emerald-700)" />
              <span>Apache Parquet Storage</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-(--emerald-700)" />
              <span>Zero Cloud Lock-in</span>
            </div>
          </div>
        </div>

        {/* ── High-Fidelity Console Mockup ── */}
        <div className="max-w-5xl mx-auto mt-14">
          <div className="rounded-xl border border-(--border-default) bg-white shadow-[0_12px_32px_rgba(28,27,24,0.08)] overflow-hidden">
            {/* Window Top Bar */}
            <div className="h-10 bg-(--bg-sidebar) border-b border-(--border-subtle) px-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-(--clay-500)/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-(--gold-500)/70" />
                <span className="w-2.5 h-2.5 rounded-full bg-(--emerald-700)/70" />
                <span className="ml-3 text-xs font-mono text-(--text-muted)">
                  gaungnusa://lakehouse/production/v_sales_monthly_gold
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-(--emerald-700)">
                <span className="w-2 h-2 rounded-full bg-(--emerald-700)" />
                <span>ACTIVE SESSION</span>
              </div>
            </div>

            {/* Console Content Area */}
            <div className="p-5 md:p-6 grid grid-cols-1 lg:grid-cols-3 gap-5 bg-(--bg-root)">
              {/* Left Column: Live DAG Flow */}
              <div className="bg-white border border-(--border-subtle) rounded-xl p-4 space-y-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-mono border-b border-(--border-subtle) pb-2 text-(--text-secondary)">
                  <span>PIPELINE ORCHESTRATION</span>
                  <span className="text-(--emerald-700) font-semibold">RUNNING</span>
                </div>

                <div className="space-y-3 relative before:absolute before:left-3 before:top-3 before:bottom-3 before:w-0.5 before:bg-(--border-default) pl-7">
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-(--bronze-700)" />
                    <p className="font-medium text-(--text-primary)">Source Ingest</p>
                    <p className="text-xs font-mono text-(--text-muted)">PostgreSQL &bull; 1.2M rows</p>
                  </div>
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-(--silver-700)" />
                    <p className="font-medium text-(--text-primary)">Clean &amp; Validate</p>
                    <p className="text-xs font-mono text-(--text-muted)">Deduplicate &bull; 0 nulls</p>
                  </div>
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-(--gold-700)" />
                    <p className="font-medium text-(--text-primary)">DuckDB Aggregation</p>
                    <p className="text-xs font-mono text-(--text-muted)">Gold Layer &bull; Parquet</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-(--border-subtle) grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="p-2 rounded bg-(--bg-root) border border-(--border-subtle)">
                    <span className="text-(--text-muted) block">DURATION</span>
                    <span className="text-(--text-primary) font-semibold">14.2s</span>
                  </div>
                  <div className="p-2 rounded bg-(--bg-root) border border-(--border-subtle)">
                    <span className="text-(--text-muted) block">THROUGHPUT</span>
                    <span className="text-(--emerald-700) font-semibold">88k rows/s</span>
                  </div>
                </div>
              </div>

              {/* Right Column (2 cols): SQL Query & Data Preview */}
              <div className="lg:col-span-2 bg-white border border-(--border-subtle) rounded-xl p-4 space-y-3 font-mono text-xs shadow-xs">
                <div className="flex items-center justify-between text-xs border-b border-(--border-subtle) pb-2">
                  <span className="text-(--text-secondary)">DUCKDB VECTORIZED QUERY</span>
                  <span className="text-(--gold-700) font-semibold">EXECUTION: 42ms</span>
                </div>

                {/* Simulated Query */}
                <div className="p-3 rounded bg-(--bg-root) border border-(--border-subtle) text-(--text-secondary) text-xs overflow-x-auto leading-relaxed">
                  <span className="text-(--emerald-700) font-semibold">SELECT</span> category,{" "}
                  <span className="text-(--silver-700) font-semibold">COUNT</span>(*){" "}
                  <span className="text-(--emerald-700) font-semibold">AS</span> total_orders,{" "}
                  <span className="text-(--silver-700) font-semibold">SUM</span>(revenue){" "}
                  <span className="text-(--emerald-700) font-semibold">AS</span> total_rev
                  <br />
                  <span className="text-(--emerald-700) font-semibold">FROM</span>{" "}
                  <span className="text-(--gold-700) font-semibold">read_parquet</span>(
                  <span className="text-(--bronze-700)">&apos;lakehouse/gold/sales/*.parquet&apos;</span>)
                  <br />
                  <span className="text-(--emerald-700) font-semibold">GROUP BY</span> category{" "}
                  <span className="text-(--emerald-700) font-semibold">ORDER BY</span> total_rev{" "}
                  <span className="text-(--emerald-700) font-semibold">DESC</span>;
                </div>

                {/* Simulated Result Table */}
                <div className="overflow-x-auto rounded border border-(--border-subtle)">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-(--bg-sidebar) text-(--text-secondary) border-b border-(--border-subtle)">
                      <tr>
                        <th className="p-2 font-semibold">CATEGORY</th>
                        <th className="p-2 font-semibold">TOTAL_ORDERS</th>
                        <th className="p-2 font-semibold text-right">TOTAL_REVENUE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle) text-(--text-secondary) bg-white">
                      <tr>
                        <td className="p-2 text-(--text-primary) font-medium">Electronics &amp; Gadgets</td>
                        <td className="p-2 tabular-nums">142,500</td>
                        <td className="p-2 text-right tabular-nums text-(--emerald-700) font-semibold">
                          Rp 12.480.000.000
                        </td>
                      </tr>
                      <tr className="bg-(--bg-root)">
                        <td className="p-2 text-(--text-primary) font-medium">Home &amp; Living</td>
                        <td className="p-2 tabular-nums">98,200</td>
                        <td className="p-2 text-right tabular-nums text-(--emerald-700) font-semibold">
                          Rp 5.120.000.000
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 text-(--text-primary) font-medium">Fashion &amp; Apparel</td>
                        <td className="p-2 tabular-nums">76,430</td>
                        <td className="p-2 text-right tabular-nums text-(--emerald-700) font-semibold">
                          Rp 3.890.000.000
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Medallion Architecture Section ── */}
      <section id="architecture" className="py-20 px-6 border-t border-(--border-subtle) bg-(--bg-sidebar)">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-mono uppercase tracking-widest text-(--gold-700) font-semibold">
              STANDAR ARSITEKTUR INDUSTRI
            </span>
            <h2
              className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Medallion Lakehouse 3-Tier
            </h2>
            <p className="text-sm text-(--text-secondary) leading-relaxed">
              Struktur data berjenjang yang menjamin integritas data mentah sekaligus menghasilkan
              tabel agregasi siap pakai tanpa rekalkulasi berulang.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Bronze Tier */}
            <div className="bg-white border border-(--border-subtle) border-t-2 border-t-(--bronze-700) rounded-xl p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-(--bronze-tint) text-(--bronze-700) font-semibold border border-(--bronze-border)">
                  BRONZE TIER
                </span>
                <Boxes size={18} className="text-(--bronze-700)" />
              </div>
              <h3
                className="text-lg font-medium text-(--text-primary)"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Raw Landing Storage
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Menyimpan seluruh payload data mentah dari upload CSV, API, atau sync database persis
                sebagaimana aslinya untuk audit trail dan penelusuran histori.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--bronze-700)" />
                  <span>Immutable raw ingest</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--bronze-700)" />
                  <span>Full source auditability</span>
                </li>
              </ul>
            </div>

            {/* Silver Tier */}
            <div className="bg-white border border-(--border-subtle) border-t-2 border-t-(--silver-700) rounded-xl p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-(--silver-tint) text-(--silver-700) font-semibold border border-(--silver-border)">
                  SILVER TIER
                </span>
                <ShieldCheck size={18} className="text-(--silver-700)" />
              </div>
              <h3
                className="text-lg font-medium text-(--text-primary)"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Validated &amp; Enriched
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Tahap standardisasi skema, dedup duplikasi data, filtering outlier, dan validasi tipe.
                Disimpan dalam format kolumnar Apache Parquet yang terkompresi.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--silver-700)" />
                  <span>Zero duplicate guarantee</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--silver-700)" />
                  <span>Standardized data schema</span>
                </li>
              </ul>
            </div>

            {/* Gold Tier */}
            <div className="bg-white border border-(--border-subtle) border-t-2 border-t-(--gold-700) rounded-xl p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-(--gold-tint) text-(--gold-700) font-semibold border border-(--gold-border)">
                  GOLD TIER
                </span>
                <Sparkles size={18} className="text-(--gold-700)" />
              </div>
              <h3
                className="text-lg font-medium text-(--text-primary)"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Business Aggregates
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Tabel siap konsumsi untuk visualisasi dashboard, pelaporan eksekutif, dan kueri BI.
                Dioptimalkan untuk performa agregasi sub-detik tanpa latensi.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--gold-700)" />
                  <span>Sub-second BI dashboard</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--gold-700)" />
                  <span>Pre-aggregated star schema</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Key Features Grid ── */}
      <section id="features" className="py-20 px-6 bg-(--bg-root)">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-mono uppercase tracking-widest text-(--emerald-700) font-semibold">
              KEMAMPUAN UTAMA
            </span>
            <h2
              className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Dirancang untuk Data Engineer &amp; Analis
            </h2>
            <p className="text-sm text-(--text-secondary) leading-relaxed">
              Mulai dari ingestion multi-format hingga builder visual dashboard terintegrasi dalam satu platform mandiri.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--gold-tint) border border-(--gold-border) flex items-center justify-center text-(--gold-700)">
                <Workflow size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Visual ETL DAG Builder
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Susun transformasi data dengan node interaktif: Clean, Deduplicate, Validate, Join, GroupBy, Sort, dan Pivot tanpa harus menulis kode ETL dari awal.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--emerald-tint) border border-(--emerald-border) flex items-center justify-center text-(--emerald-700)">
                <Cpu size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Vectorized DuckDB Engine
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Jalankan kueri analitik SQL langsung di atas file Parquet dengan eksekusi vektor C++ mandiri. Jauh lebih cepat dari basis data relasional biasa.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--silver-tint) border border-(--silver-border) flex items-center justify-center text-(--silver-700)">
                <BarChart3 size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Visual Dashboard Builder
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Bangun visualisasi data interaktif dengan drag-and-drop grid: Line Chart, Bar Breakdown, Pie, Table Explorer, dan KPI metrics card.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--emerald-tint) border border-(--emerald-border) flex items-center justify-center text-(--emerald-700)">
                <Activity size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                End-to-End Data Lineage
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Lacak jejak silsilah data secara visual dari file awal, transformasi yang dilalui, layer lakehouse tujuan, hingga grafik dashboard yang terpengaruh.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--bronze-tint) border border-(--bronze-border) flex items-center justify-center text-(--bronze-700)">
                <Server size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Multi-Source Ingestion
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Dukungan upload berkas CSV, Excel (.xlsx), file JSON, dan sinkronisasi berkala dari database PostgreSQL maupun REST API eksternal.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="bg-white border border-(--border-subtle) rounded-xl p-6 space-y-3 hover:border-(--border-default) hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-(--danger-tint) border border-(--danger-border) flex items-center justify-center text-(--danger-700)">
                <Lock size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Multi-Tenant &amp; RBAC
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Isolasi data antar tenant organisasi dan hak akses berbasis peran (Admin, Editor, Viewer) dengan proteksi query injection berlapis.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Performance & Spec Strip ── */}
      <section id="performance" className="py-16 px-6 border-t border-(--border-subtle) bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--gold-700)">10x+</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Kecepatan Kueri OLAP</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--text-primary)">&lt; 50ms</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Latensi Agregasi Parquet</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--emerald-700)">100%</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Mandiri (Self-Hosted)</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--silver-700)">3-Tier</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Medallion Structure</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Bottom Call to Action ── */}
      <section className="py-20 px-6 border-t border-(--border-subtle) bg-(--bg-root) text-center relative">
        <div className="max-w-2xl mx-auto space-y-6">
          <h2
            className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Siap Mengorkestrasi Data Anda?
          </h2>
          <p className="text-sm text-(--text-secondary) leading-relaxed">
            Mulai dari satu file CSV atau database operasional Anda. Rasakan kecepatan analisis data
            lakehouse berbasis DuckDB hari ini.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-3.5 px-8 inline-flex shadow-sm"
            >
              <span>Masuk ke Konsol Gaung</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-(--border-subtle) py-8 px-6 bg-(--bg-sidebar) text-xs text-(--text-muted)">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span
              className="italic font-semibold text-(--emerald-700)"
              style={{ fontFamily: "var(--font-display)" }}
            >
              GaungNusa
            </span>
            <span>&bull;</span>
            <span>Enterprise Data Lakehouse Platform</span>
          </div>
          <div className="flex items-center gap-6 font-mono text-xs">
            <a
              href="https://github.com/EkoSuryaHadi/nusagaung"
              target="_blank"
              rel="noreferrer"
              className="hover:text-(--text-primary) transition-colors"
            >
              GitHub Repository
            </a>
            <Link href="/login" className="hover:text-(--text-primary) transition-colors">
              Masuk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
