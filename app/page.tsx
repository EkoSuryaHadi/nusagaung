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
    <div className="min-h-screen flex flex-col selection:bg-[rgba(212,168,83,0.25)] selection:text-white">
      {/* ── Top Navigation Bar ── */}
      <header className="sticky top-0 z-50 border-b border-(--border-subtle) bg-[rgba(13,13,12,0.85)] backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          {/* Brand Logo */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-8 h-8 rounded-lg bg-[rgba(212,168,83,0.12)] border border-[rgba(212,168,83,0.25)] flex items-center justify-center text-(--gold-400) group-hover:border-(--gold-400) transition-colors">
              <span className="font-serif font-bold text-base italic">G</span>
            </div>
            <div className="flex flex-col">
              <span
                className="text-base font-normal tracking-wide text-(--text-primary) group-hover:text-(--gold-400) transition-colors"
                style={{ fontFamily: "var(--font-display)" }}
              >
                GAUNG NUSA
              </span>
              <span className="text-[9px] font-mono tracking-widest text-(--text-muted) -mt-1 uppercase">
                Data Lakehouse
              </span>
            </div>
          </Link>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-8 text-xs font-medium text-(--text-secondary)">
            <a href="#architecture" className="hover:text-(--gold-400) transition-colors">
              Arsitektur Medallion
            </a>
            <a href="#features" className="hover:text-(--gold-400) transition-colors">
              Fitur Platform
            </a>
            <a href="#performance" className="hover:text-(--gold-400) transition-colors">
              Performa DuckDB
            </a>
            <a href="/login" className="hover:text-(--gold-400) transition-colors">
              Dokumentasi
            </a>
          </nav>

          {/* Action Button */}
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-xs text-(--text-secondary) hover:text-(--text-primary) px-3 py-2 transition-colors hidden sm:block"
            >
              Sign In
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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-(--bg-elevated) border border-(--border-default) text-(--gold-400) text-xs font-mono tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-(--gold-400) animate-pulse" />
            <span>GAUNG DATA LAKEHOUSE &bull; MEDALLION 3-TIER</span>
          </div>

          {/* Editorial Display Heading */}
          <h1
            className="text-4xl sm:text-6xl md:text-7xl font-normal tracking-tight text-(--text-primary) leading-[1.12]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Data Mengalir,<br />
            <span className="italic text-(--gold-400)">Insight Bergema.</span>
          </h1>

          {/* Value Proposition */}
          <p className="text-base sm:text-lg text-(--text-secondary) max-w-2xl mx-auto leading-relaxed font-light">
            Platform data engineering &amp; lakehouse modern yang mengorkestrasi alur data dari berbagai
            sumber mentah ke dalam arsitektur Medallion terstruktur. Dioptimalkan dengan mesin analitik
            kolumnar DuckDB berkecepatan tinggi.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
            <Link
              href="/login"
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-3 px-6 w-full sm:w-auto shadow-md"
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
              <CheckCircle2 size={14} className="text-(--gold-400)" />
              <span>Embedded DuckDB Engine</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-(--gold-400)" />
              <span>Apache Parquet Storage</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-(--gold-400)" />
              <span>Zero Cloud Lock-in</span>
            </div>
          </div>
        </div>

        {/* ── High-Fidelity Console Mockup ── */}
        <div className="max-w-5xl mx-auto mt-14">
          <div className="rounded-xl border border-(--border-strong) bg-(--bg-surface) shadow-2xl overflow-hidden">
            {/* Window Top Bar */}
            <div className="h-10 bg-(--bg-elevated) border-b border-(--border-subtle) px-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[rgba(196,114,79,0.5)]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[rgba(212,168,83,0.5)]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[rgba(138,155,122,0.5)]" />
                <span className="ml-3 text-[11px] font-mono text-(--text-muted)">
                  gaungnusa://lakehouse/production/v_sales_monthly_gold
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-(--text-muted)">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>ACTIVE SESSION</span>
              </div>
            </div>

            {/* Console Content Area */}
            <div className="p-5 md:p-6 grid grid-cols-1 lg:grid-cols-3 gap-5 bg-(--bg-root)">
              {/* Left Column: Live DAG Flow */}
              <div className="card-raised p-4 space-y-4">
                <div className="flex items-center justify-between text-xs font-mono border-b border-(--border-subtle) pb-2 text-(--text-secondary)">
                  <span>PIPELINE ORCHESTRATION</span>
                  <span className="text-emerald-400">RUNNING</span>
                </div>

                <div className="space-y-3 relative before:absolute before:left-3 before:top-3 before:bottom-3 before:w-0.5 before:bg-(--border-default) pl-7">
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <p className="font-medium text-(--text-primary)">Source Ingest</p>
                    <p className="text-[10px] font-mono text-(--text-muted)">PostgreSQL &bull; 1.2M rows</p>
                  </div>
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-cyan-400" />
                    <p className="font-medium text-(--text-primary)">Clean &amp; Validate</p>
                    <p className="text-[10px] font-mono text-(--text-muted)">Deduplicate &bull; 0 nulls</p>
                  </div>
                  <div className="relative text-xs">
                    <span className="absolute -left-7 top-1 w-2.5 h-2.5 rounded-full bg-(--gold-400)" />
                    <p className="font-medium text-(--text-primary)">DuckDB Aggregation</p>
                    <p className="text-[10px] font-mono text-(--text-muted)">Gold Layer &bull; Parquet</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-(--border-subtle) grid grid-cols-2 gap-2 text-[10px] font-mono">
                  <div className="p-2 rounded bg-(--bg-surface) border border-(--border-subtle)">
                    <span className="text-(--text-muted) block">DURATION</span>
                    <span className="text-(--text-primary) font-semibold">14.2s</span>
                  </div>
                  <div className="p-2 rounded bg-(--bg-surface) border border-(--border-subtle)">
                    <span className="text-(--text-muted) block">THROUGHPUT</span>
                    <span className="text-emerald-400 font-semibold">88k rows/s</span>
                  </div>
                </div>
              </div>

              {/* Right Column (2 cols): SQL Query & Data Preview */}
              <div className="lg:col-span-2 card-raised p-4 space-y-3 font-mono text-xs">
                <div className="flex items-center justify-between text-[11px] border-b border-(--border-subtle) pb-2">
                  <span className="text-(--text-secondary)">DUCKDB VECTORIZED QUERY</span>
                  <span className="text-(--gold-400)">EXECUTION: 42ms</span>
                </div>

                {/* Simulated Query */}
                <div className="p-3 rounded bg-(--bg-surface) border border-(--border-subtle) text-(--text-secondary) text-[11px] overflow-x-auto leading-relaxed">
                  <span className="text-purple-400">SELECT</span> category, <span className="text-cyan-400">COUNT</span>(*) <span className="text-purple-400">AS</span> total_orders, <span className="text-cyan-400">SUM</span>(revenue) <span className="text-purple-400">AS</span> total_rev<br />
                  <span className="text-purple-400">FROM</span> <span className="text-(--gold-400)">read_parquet</span>(<span className="text-emerald-400">&apos;lakehouse/gold/sales/*.parquet&apos;</span>)<br />
                  <span className="text-purple-400">GROUP BY</span> category <span className="text-purple-400">ORDER BY</span> total_rev <span className="text-purple-400">DESC</span>;
                </div>

                {/* Simulated Result Table */}
                <div className="overflow-x-auto rounded border border-(--border-subtle)">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-(--bg-elevated) text-(--text-muted) border-b border-(--border-subtle)">
                      <tr>
                        <th className="p-2 font-medium">CATEGORY</th>
                        <th className="p-2 font-medium">TOTAL_ORDERS</th>
                        <th className="p-2 font-medium text-right">TOTAL_REVENUE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle) text-(--text-secondary)">
                      <tr>
                        <td className="p-2 text-(--text-primary) font-medium">Electronics &amp; Gadgets</td>
                        <td className="p-2 tabular-nums">142,500</td>
                        <td className="p-2 text-right tabular-nums text-emerald-400 font-semibold">Rp 12.480.000.000</td>
                      </tr>
                      <tr>
                        <td className="p-2 text-(--text-primary) font-medium">Home &amp; Living</td>
                        <td className="p-2 tabular-nums">98,200</td>
                        <td className="p-2 text-right tabular-nums text-emerald-400 font-semibold">Rp 5.120.000.000</td>
                      </tr>
                      <tr>
                        <td className="p-2 text-(--text-primary) font-medium">Fashion &amp; Apparel</td>
                        <td className="p-2 tabular-nums">76,430</td>
                        <td className="p-2 text-right tabular-nums text-emerald-400 font-semibold">Rp 3.890.000.000</td>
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
      <section id="architecture" className="py-20 px-6 border-t border-(--border-subtle) bg-(--bg-surface)">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-mono uppercase tracking-widest text-(--gold-400)">
              STANDAR ARSITEKTUR INDUSTRI
            </span>
            <h2
              className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Medallion Lakehouse 3-Tier
            </h2>
            <p className="text-sm text-(--text-secondary) leading-relaxed font-light">
              Struktur data berjenjang yang menjamin integritas data mentah sekaligus menghasilkan
              tabel agregasi siap pakai tanpa rekalkulasi berulang.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Bronze Tier */}
            <div className="card p-6 space-y-4 relative overflow-hidden border-t-2 border-t-(--clay-400)">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-(--clay-dim) text-(--clay-400) font-semibold border border-[rgba(196,114,79,0.3)]">
                  BRONZE TIER
                </span>
                <Boxes size={18} className="text-(--clay-400)" />
              </div>
              <h3 className="text-lg font-medium text-(--text-primary) font-serif">
                Raw Landing Storage
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Menyimpan seluruh payload data mentah dari upload CSV, API, atau sync database persis
                sebagaimana aslinya untuk audit trail dan penelusuran histori.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--clay-400)" />
                  <span>Immutable raw ingest</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--clay-400)" />
                  <span>Full source auditability</span>
                </li>
              </ul>
            </div>

            {/* Silver Tier */}
            <div className="card p-6 space-y-4 relative overflow-hidden border-t-2 border-t-slate-400">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-slate-500/10 text-slate-300 font-semibold border border-slate-500/20">
                  SILVER TIER
                </span>
                <ShieldCheck size={18} className="text-slate-300" />
              </div>
              <h3 className="text-lg font-medium text-(--text-primary) font-serif">
                Validated &amp; Enriched
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Tahap standardisasi skema, dedup duplikasi data, filtering outlier, dan validasi tipe.
                Disimpan dalam format kolumnar Apache Parquet yang terkompresi.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                  <span>Zero duplicate guarantee</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                  <span>Standardized data schema</span>
                </li>
              </ul>
            </div>

            {/* Gold Tier */}
            <div className="card p-6 space-y-4 relative overflow-hidden border-t-2 border-t-(--gold-400)">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-(--gold-dim) text-(--gold-400) font-semibold border border-[rgba(212,168,83,0.3)]">
                  GOLD TIER
                </span>
                <Sparkles size={18} className="text-(--gold-400)" />
              </div>
              <h3 className="text-lg font-medium text-(--text-primary) font-serif">
                Business Aggregates
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed">
                Tabel siap konsumsi untuk visualisasi dashboard, pelaporan eksekutif, dan kueri BI.
                Dioptimalkan untuk performa agregasi sub-detik tanpa latensi.
              </p>
              <ul className="text-xs text-(--text-secondary) space-y-2 pt-2 border-t border-(--border-subtle) font-mono">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--gold-400)" />
                  <span>Sub-second BI dashboard</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-(--gold-400)" />
                  <span>Pre-aggregated star schema</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Key Features Grid ── */}
      <section id="features" className="py-20 px-6">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-mono uppercase tracking-widest text-(--gold-400)">
              KEMAMPUAN UTAMA
            </span>
            <h2
              className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Dirancang untuk Data Engineer &amp; Analis
            </h2>
            <p className="text-sm text-(--text-secondary) leading-relaxed font-light">
              Mulai dari ingestion multi-format hingga builder visual dashboard terintegrasi dalam satu platform mandiri.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-[rgba(212,168,83,0.1)] border border-[rgba(212,168,83,0.2)] flex items-center justify-center text-(--gold-400)">
                <Workflow size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Visual ETL DAG Builder
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Susun transformasi data dengan node interaktif: Clean, Deduplicate, Validate, Join, GroupBy, Sort, dan Pivot tanpa harus menulis kode ETL dari awal.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Cpu size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Vectorized DuckDB Engine
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Jalankan kueri analitik SQL langsung di atas file Parquet dengan eksekusi vektor C++ mandiri. Jauh lebih cepat dari basis data relasional biasa.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                <BarChart3 size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Visual Dashboard Builder
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Bangun visualisasi data interaktif dengan drag-and-drop grid: Line Chart, Bar Breakdown, Pie, Table Explorer, dan KPI metrics card.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                <Activity size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                End-to-End Data Lineage
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Lacak jejak silsilah data secara visual dari file awal, transformasi yang dilalui, layer lakehouse tujuan, hingga grafik dashboard yang terpengaruh.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Server size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Multi-Source Ingestion
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Dukungan upload berkas CSV, Excel (.xlsx), file JSON, dan sinkronisasi berkala dari database PostgreSQL maupun REST API eksternal.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="card-raised p-6 space-y-3 hover:border-(--border-strong) transition-all">
              <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                <Lock size={20} />
              </div>
              <h3 className="text-base font-semibold text-(--text-primary)">
                Multi-Tenant &amp; RBAC
              </h3>
              <p className="text-xs text-(--text-muted) leading-relaxed font-light">
                Isolasi data antar tenant organisasi dan hak akses berbasis peran (Admin, Editor, Viewer) dengan proteksi query injection berlapis.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Performance & Spec Strip ── */}
      <section id="performance" className="py-16 px-6 border-t border-(--border-subtle) bg-(--bg-surface)">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--gold-400)">10x+</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Kecepatan Kueri OLAP</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-(--text-primary)">&lt; 50ms</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Latensi Agregasi Parquet</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-emerald-400">100%</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Mandiri (Self-Hosted)</p>
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl font-mono font-medium text-sky-400">3-Tier</div>
              <p className="text-xs text-(--text-muted) uppercase tracking-wider">Medallion Structure</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Bottom Call to Action ── */}
      <section className="py-20 px-6 border-t border-(--border-subtle) text-center relative">
        <div className="max-w-2xl mx-auto space-y-6">
          <h2
            className="text-3xl sm:text-4xl font-normal text-(--text-primary)"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Siap Mengorkestrasi Data Anda?
          </h2>
          <p className="text-sm text-(--text-secondary) font-light leading-relaxed">
            Mulai dari satu file CSV atau database operasional Anda. Rasakan kecepatan analisis data
            lakehouse berbasis DuckDB hari ini.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-3.5 px-8 inline-flex shadow-lg"
            >
              <span>Masuk ke Konsol Gaung</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-(--border-subtle) py-8 px-6 bg-(--bg-root) text-xs text-(--text-muted)">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-serif italic font-semibold text-(--gold-400)">GAUNG NUSA</span>
            <span>&bull;</span>
            <span>Enterprise Data Lakehouse Platform</span>
          </div>
          <div className="flex items-center gap-6 font-mono text-[11px]">
            <a href="https://github.com/EkoSuryaHadi/nusagaung" target="_blank" rel="noreferrer" className="hover:text-(--text-primary) transition-colors">
              GitHub Repository
            </a>
            <Link href="/login" className="hover:text-(--text-primary) transition-colors">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
