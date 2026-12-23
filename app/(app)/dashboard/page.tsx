"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Database,
  GitBranch,
  Layers,
  ArrowRight,
  Plus,
  Sparkles,
  Network,
  Activity,
  HeartPulse,
  BarChart3,
} from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";

interface DashboardData {
  session?: {
    id: number;
    name: string;
    role: string;
  };
  counts?: { bronze: number; silver: number; gold: number };
  recentPipelines?: Array<{ id: number; name: string; status: string; updatedAt: string }>;
  recentSources?: Array<{ id: number; name: string; type: string; createdAt: string }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/dashboard");
      setData(res.ok ? await res.json() : null);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="skeleton" style={{ width: 320, height: 36, borderRadius: 8 }} />
        <div className="skeleton" style={{ width: 220, height: 18, borderRadius: 6 }} />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-[#EAE5DA] rounded-xl p-5">
              <div className="skeleton" style={{ width: 120, height: 22, marginBottom: 14 }} />
              <div className="skeleton" style={{ width: 72, height: 34 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data?.session) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <ErrorState title="Beranda gagal dimuat" onRetry={load} />
      </div>
    );
  }

  const { session, counts, recentPipelines = [], recentSources = [] } = data;

  const medallionTiers = [
    {
      key: "BRONZE" as const,
      style: MEDALLION_BADGE_STYLES.BRONZE,
      count: counts?.bronze ?? 0,
      desc: "Data mentah hasil ingesti dari file, API, dan database.",
      href: "/lakehouse",
    },
    {
      key: "SILVER" as const,
      style: MEDALLION_BADGE_STYLES.SILVER,
      count: counts?.silver ?? 0,
      desc: "Dataset tervalidasi, bersih, dan siap ditransformasi.",
      href: "/lakehouse",
    },
    {
      key: "GOLD" as const,
      style: MEDALLION_BADGE_STYLES.GOLD,
      count: counts?.gold ?? 0,
      desc: "Tabel agregat kurasi untuk analitik & dashboard eksekutif.",
      href: "/lakehouse",
    },
  ];

  const governanceLinks = [
    {
      href: "/lineage",
      title: "Silsilah Data",
      desc: "Peta ketergantungan hulu-hilir tabel & pipeline.",
      icon: Network,
    },
    {
      href: "/streaming",
      title: "Monitor Streaming",
      desc: "Pantau aliran ingesti event secara real-time.",
      icon: Activity,
    },
    {
      href: "/health-monitor",
      title: "Kesehatan Mesin",
      desc: "Status mesin DuckDB, memori, dan kesehatan sistem.",
      icon: HeartPulse,
    },
    {
      href: "/dashboards",
      title: "Penyusun Visual",
      desc: "Kelola & publikasikan laporan analitik interaktif.",
      icon: BarChart3,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* ── Editorial Greeting Header ── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-[#EAE5DA]">
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider"
              style={{
                background: "#E6F2EE",
                color: "#0D5C46",
                border: "1px solid #BCE3D6",
              }}
            >
              Ringkasan Eksekutif
            </span>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium uppercase tracking-wider"
              style={{
                background: "#FCF5E3",
                color: "#8F5B14",
                border: "1px solid #EAD096",
              }}
            >
              {session.role}
            </span>
          </div>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              color: "#1C1B18",
              fontSize: "clamp(26px, 3vw, 34px)",
              fontWeight: 500,
              lineHeight: 1.18,
              letterSpacing: "-0.015em",
              margin: 0,
            }}
          >
            Selamat datang kembali, {session.name}
          </h1>
          <p
            style={{
              fontFamily: "var(--font-body)",
              color: "#57534A",
              fontSize: "14px",
              marginTop: "6px",
              marginBottom: 0,
            }}
          >
            Pantau kesehatan Lakehouse Medallion, aktivitas pipeline ETL, dan analitik AI Anda dalam satu ruang kerja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <CanMutate><Link href="/sources/new" className="btn btn-secondary">
            <Plus size={15} />
            Sumber Data
          </Link></CanMutate>
          <CanMutate><Link href="/pipelines/new" className="btn btn-primary">
            <Plus size={15} />
            Buat Pipeline
          </Link></CanMutate>
        </div>
      </div>

      {/* ── Medallion 3-Tier Summary Strip ── */}
      <section aria-label="Ringkasan Medallion Lakehouse" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers size={16} style={{ color: "#0D5C46" }} />
            <h2
              style={{
                fontFamily: "var(--font-display)",
                color: "#1C1B18",
                fontSize: "19px",
                fontWeight: 500,
                margin: 0,
              }}
            >
              Arsitektur Medallion Lakehouse
            </h2>
          </div>
          <Link
            href="/lakehouse"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors hover:underline"
            style={{ color: "#0D5C46" }}
          >
            Buka Penjelajah Lakehouse
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {medallionTiers.map((tier) => (
            <Link
              key={tier.key}
              href={tier.href}
              className="group bg-white border border-[#EAE5DA] rounded-xl p-5 transition-all hover:border-[#0D5C46] hover:shadow-sm flex flex-col justify-between gap-4 no-underline"
              style={{ textDecoration: "none" }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold tracking-wide"
                  style={{
                    background: tier.style.bg,
                    color: tier.style.text,
                    border: `1px solid ${tier.style.border}`,
                  }}
                >
                  {tier.style.label}
                </span>
                <ArrowRight
                  size={15}
                  className="transition-transform group-hover:translate-x-0.5"
                  style={{ color: "#6E685C" }}
                />
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "34px",
                      fontWeight: 500,
                      color: "#1C1B18",
                      lineHeight: 1.1,
                    }}
                  >
                    {tier.count}
                  </span>
                  <span className="text-xs font-medium" style={{ color: "#6E685C" }}>
                    tabel tersimpan
                  </span>
                </div>
                <p className="text-xs mt-2 mb-0 leading-relaxed" style={{ color: "#57534A" }}>
                  {tier.desc}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Asymmetric 2-Column Workspace ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left Column (8 cols): Recent ETL Pipelines & Recent Data Sources */}
        <div className="lg:col-span-8 space-y-6">
          {/* Recent ETL Pipelines */}
          <div className="bg-white border border-[#EAE5DA] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EAE5DA]">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ background: "#E6F2EE", color: "#0D5C46" }}
                >
                  <GitBranch size={16} />
                </div>
                <div>
                  <h3
                    style={{
                      fontFamily: "var(--font-display)",
                      color: "#1C1B18",
                      fontSize: "18px",
                      fontWeight: 500,
                      margin: 0,
                    }}
                  >
                    Pipeline ETL Terbaru
                  </h3>
                  <p className="text-xs m-0" style={{ color: "#6E685C" }}>
                    Alur transformasi aktif dan draf terbaru di workspace
                  </p>
                </div>
              </div>
              <Link
                href="/pipelines"
                className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
                style={{ color: "#0D5C46" }}
              >
                Lihat semua <ArrowRight size={13} />
              </Link>
            </div>

            {recentPipelines.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm mb-3" style={{ color: "#6E685C" }}>
                  Belum ada pipeline ETL yang dibuat.
                </p>
                <CanMutate><Link href="/pipelines/new" className="btn btn-secondary text-xs">
                  <Plus size={14} /> Buat Pipeline Pertama
                </Link></CanMutate>
              </div>
            ) : (
              <div className="divide-y divide-[#EAE5DA]">
                {recentPipelines.map((p) => (
                  <Link
                    key={p.id}
                    href={`/pipelines/${p.id}`}
                    className="group flex items-center justify-between px-6 py-3.5 transition-colors hover:bg-[#FAF8F5] border-l-[3px] border-l-transparent hover:border-l-[#0D5C46]"
                    style={{ textDecoration: "none" }}
                  >
                    <div className="min-w-0 pr-4">
                      <div
                        className="text-sm font-medium truncate group-hover:text-[#0D5C46] transition-colors"
                        style={{ color: "#1C1B18" }}
                      >
                        {p.name}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: "#6E685C" }}>
                        Diperbarui{" "}
                        {new Date(p.updatedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                    <span className={p.status === "ACTIVE" ? "badge badge-active" : "badge badge-draft"}>
                      {p.status}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent Data Sources */}
          <div className="bg-white border border-[#EAE5DA] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EAE5DA]">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ background: "#FCF5E3", color: "#8F5B14" }}
                >
                  <Database size={16} />
                </div>
                <div>
                  <h3
                    style={{
                      fontFamily: "var(--font-display)",
                      color: "#1C1B18",
                      fontSize: "18px",
                      fontWeight: 500,
                      margin: 0,
                    }}
                  >
                    Sumber Data Terbaru
                  </h3>
                  <p className="text-xs m-0" style={{ color: "#6E685C" }}>
                    Berkas CSV/Excel, Google Sheets, dan koneksi database terhubung
                  </p>
                </div>
              </div>
              <Link
                href="/sources"
                className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
                style={{ color: "#0D5C46" }}
              >
                Lihat semua <ArrowRight size={13} />
              </Link>
            </div>

            {recentSources.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm mb-3" style={{ color: "#6E685C" }}>
                  Belum ada sumber data yang terhubung.
                </p>
                <CanMutate><Link href="/sources/new" className="btn btn-secondary text-xs">
                  <Plus size={14} /> Tambah Sumber Data
                </Link></CanMutate>
              </div>
            ) : (
              <div className="divide-y divide-[#EAE5DA]">
                {recentSources.map((s) => (
                  <Link
                    key={s.id}
                    href={`/sources/${s.id}`}
                    className="group flex items-center justify-between px-6 py-3.5 transition-colors hover:bg-[#FAF8F5] border-l-[3px] border-l-transparent hover:border-l-[#0D5C46]"
                    style={{ textDecoration: "none" }}
                  >
                    <div className="min-w-0 pr-4">
                      <div
                        className="text-sm font-medium truncate group-hover:text-[#0D5C46] transition-colors"
                        style={{ color: "#1C1B18" }}
                      >
                        {s.name}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: "#6E685C" }}>
                        Ditambahkan{" "}
                        {new Date(s.createdAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold uppercase tracking-wide"
                      style={{
                        background: "#F4F0E8",
                        color: "#57534A",
                        border: "1px solid #EAE5DA",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {s.type}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (4 cols): Tanya Data AI Launcher + Governance & Observability */}
        <div className="lg:col-span-4 space-y-6">
          {/* Tanya Data AI Launcher Card */}
          <div
            className="rounded-xl p-6 space-y-4"
            style={{
              background: "linear-gradient(160deg, #FFFFFF 0%, #E6F2EE 100%)",
              border: "1px solid #BCE3D6",
            }}
          >
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center"
                style={{ background: "#0D5C46", color: "#FFFFFF" }}
              >
                <Sparkles size={18} />
              </div>
              <div>
                <span
                  className="text-xs font-semibold uppercase tracking-wider block"
                  style={{ color: "#0D5C46" }}
                >
                  Analitik Generatif
                </span>
                <h3
                  style={{
                    fontFamily: "var(--font-display)",
                    color: "#1C1B18",
                    fontSize: "19px",
                    fontWeight: 500,
                    margin: 0,
                  }}
                >
                  Tanya Data AI
                </h3>
              </div>
            </div>

            <p className="text-xs leading-relaxed m-0" style={{ color: "#57534A" }}>
              Ajukan pertanyaan bisnis dalam bahasa Indonesia dan dapatkan query SQL otomatis, visualisasi, serta ringkasan eksekutif dari tabel Lakehouse Anda.
            </p>

            <Link
              href="/tanya-data"
              className="btn btn-primary w-full justify-between"
              style={{ textDecoration: "none" }}
            >
              <span>Mulai Tanya Data</span>
              <ArrowRight size={15} />
            </Link>
          </div>

          {/* Governance & Observability Quick Links */}
          <div className="bg-white border border-[#EAE5DA] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAE5DA]">
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  color: "#1C1B18",
                  fontSize: "17px",
                  fontWeight: 500,
                  margin: 0,
                }}
              >
                Tata Kelola &amp; Observabilitas
              </h3>
            </div>
            <div className="divide-y divide-[#EAE5DA]">
              {governanceLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-[#FAF8F5]"
                    style={{ textDecoration: "none" }}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        background: "#F4F0E8",
                        color: "#0D5C46",
                        border: "1px solid #EAE5DA",
                      }}
                    >
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-sm font-medium group-hover:text-[#0D5C46] transition-colors flex items-center justify-between"
                        style={{ color: "#1C1B18" }}
                      >
                        <span>{item.title}</span>
                        <ArrowRight
                          size={13}
                          className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                          style={{ color: "#0D5C46" }}
                        />
                      </div>
                      <p className="text-xs mt-0.5 mb-0" style={{ color: "#6E685C" }}>
                        {item.desc}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
