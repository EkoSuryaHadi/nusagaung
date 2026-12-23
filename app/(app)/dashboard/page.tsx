"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Plus, Sparkles } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import { timeAgo } from "@/lib/relative-time";
import type { AttentionItem } from "@/lib/attention";
import CanMutate from "@/components/CanMutate";
import { useCanMutate } from "@/hooks/useCanMutate";
import ErrorState from "@/components/ui/ErrorState";
import PageHeader from "@/components/ui/PageHeader";
import StatusBadge from "@/components/ui/StatusBadge";

interface HomeData {
  session?: { id: number; name: string; role: string };
  counts?: { bronze: number; silver: number; gold: number };
  attention?: AttentionItem[];
  attentionTotal?: number;
  recentPipelines?: {
    id: number;
    name: string;
    status: string;
    updatedAt: string;
    lastRun: { status: string; createdAt: string } | null;
  }[];
  recentSources?: { id: number; name: string; type: string; createdAt: string }[];
}

const TIERS = [
  { key: "BRONZE", count: "bronze", desc: "Data mentah dari file, API, dan database" },
  { key: "SILVER", count: "silver", desc: "Sudah divalidasi dan dibersihkan" },
  { key: "GOLD", count: "gold", desc: "Agregat siap untuk dashboard" },
] as const;

const rowClass =
  "flex items-center justify-between gap-4 px-5 py-3.5 no-underline transition-colors hover:bg-(--bg-root)";

function Panel({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-(--border-subtle) rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-(--border-subtle)">
        <h2 className="m-0 text-lg font-medium" style={{ fontFamily: "var(--font-display)" }}>
          {title}
        </h2>
        {href && (
          <Link href={href} className="text-sm font-medium text-(--emerald-700) hover:underline whitespace-nowrap">
            Lihat semua
          </Link>
        )}
      </div>
      <div className="divide-y divide-(--border-subtle)">{children}</div>
    </section>
  );
}

export default function HomePage() {
  const canEdit = useCanMutate();
  const [data, setData] = useState<HomeData | null>(null);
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
      <div className="space-y-5" aria-busy="true" aria-label="Memuat beranda">
        <div className="skeleton" style={{ width: 280, height: 38 }} />
        <div className="skeleton" style={{ height: 170 }} />
        <div className="skeleton" style={{ height: 96 }} />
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

  const { session, counts, attention = [], attentionTotal = 0, recentPipelines = [], recentSources = [] } = data;
  const isNew = recentSources.length === 0 && recentPipelines.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Halo, ${session.name}`}
        description={
          isNew
            ? canEdit
              ? "Mulai dengan menghubungkan data pertama Anda."
              : "Belum ada data. Administrator atau analis perlu menghubungkannya."
            : attentionTotal > 0
              ? `${attentionTotal} hal perlu Anda periksa.`
              : "Tidak ada masalah yang terdeteksi."
        }
        actions={
          <CanMutate>
            <Link href="/sources/new" className={isNew ? "btn btn-primary" : "btn btn-secondary"}>
              <Plus size={15} /> Sumber Data
            </Link>
            <Link href="/pipelines/new" className={isNew ? "btn btn-secondary" : "btn btn-primary"}>
              <Plus size={15} /> Buat Pipeline
            </Link>
          </CanMutate>
        }
      />

      {!isNew && (
        <Panel title="Perlu perhatian">
          {attention.length === 0 ? (
            <p className="m-0 flex items-center gap-2.5 px-5 py-4 text-sm text-(--text-secondary)">
              <CheckCircle2 size={18} className="text-(--emerald-700) shrink-0" aria-hidden="true" />
              Tidak ada pipeline yang gagal atau tabel teraudit yang kualitasnya rendah.
            </p>
          ) : (
            <>
              {attention.map((item) => {
                const danger = item.severity === "danger";
                const Icon = danger ? AlertCircle : AlertTriangle;
                return (
                  <Link key={item.id} href={item.href} className={rowClass}>
                    <span className="flex items-start gap-3 min-w-0">
                      <Icon
                        size={18}
                        className="shrink-0 mt-0.5"
                        style={{ color: danger ? "var(--danger-700)" : "var(--gold-700)" }}
                        aria-label={danger ? "Mendesak" : "Peringatan"}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-(--text-primary)">{item.title}</span>
                        <span className="block text-sm text-(--text-secondary) wrap-break-word">{item.detail}</span>
                      </span>
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1 text-sm font-medium text-(--emerald-700) whitespace-nowrap">
                      {item.action} <ArrowRight size={14} aria-hidden="true" />
                    </span>
                  </Link>
                );
              })}
              {attentionTotal > attention.length && (
                <p className="m-0 px-5 py-3 text-sm text-(--text-muted)">
                  dan {attentionTotal - attention.length} lainnya di{" "}
                  <Link href="/pipelines" className="text-(--emerald-700)">Pipeline ETL</Link> atau{" "}
                  <Link href="/lakehouse" className="text-(--emerald-700)">Lakehouse</Link>
                </p>
              )}
            </>
          )}
        </Panel>
      )}

      <section aria-label="Jumlah tabel per layer" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {TIERS.map((tier) => {
          const style = MEDALLION_BADGE_STYLES[tier.key];
          return (
            <Link
              key={tier.key}
              href={`/lakehouse?layer=${tier.count}`}
              className="bg-white border border-(--border-subtle) rounded-xl px-5 py-4 no-underline transition-colors hover:border-(--emerald-700)"
            >
              <span className="flex items-center justify-between gap-3">
                <span
                  className="px-2.5 py-0.5 rounded-full border text-xs font-semibold"
                  style={{ background: style.bg, color: style.text, borderColor: style.border }}
                >
                  {style.label}
                </span>
                <span className="text-(--text-primary)">
                  <strong className="text-2xl font-medium" style={{ fontFamily: "var(--font-display)" }}>
                    {(counts?.[tier.count] ?? 0).toLocaleString("id-ID")}
                  </strong>{" "}
                  <span className="text-sm text-(--text-muted)">tabel</span>
                </span>
              </span>
              <span className="block mt-2 text-sm text-(--text-secondary)">{tier.desc}</span>
            </Link>
          );
        })}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2">
          <Panel title="Pipeline terbaru" href="/pipelines">
            {recentPipelines.length === 0 ? (
              <p className="m-0 px-5 py-8 text-center text-sm text-(--text-muted)">
                Belum ada pipeline. Pipeline membersihkan dan mengolah data mentah menjadi siap pakai.
              </p>
            ) : (
              recentPipelines.map((p) => (
                <Link key={p.id} href={`/pipelines/${p.id}`} className={rowClass}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-(--text-primary) truncate">{p.name}</span>
                    <span className="block text-sm text-(--text-muted)">
                      {p.lastRun ? `Dijalankan ${timeAgo(p.lastRun.createdAt)}` : "Belum pernah dijalankan"}
                    </span>
                  </span>
                  {/* Hasil eksekusi lebih penting daripada status jadwal. */}
                  <StatusBadge status={p.lastRun?.status ?? p.status} />
                </Link>
              ))
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Sumber data terbaru" href="/sources">
            {recentSources.length === 0 ? (
              <p className="m-0 px-5 py-8 text-center text-sm text-(--text-muted)">Belum ada sumber data.</p>
            ) : (
              recentSources.map((s) => (
                <Link key={s.id} href={`/sources/${s.id}`} className={rowClass}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-(--text-primary) truncate">{s.name}</span>
                    <span className="block text-sm text-(--text-muted)">
                      {s.type} · ditambahkan {timeAgo(s.createdAt)}
                    </span>
                  </span>
                </Link>
              ))
            )}
          </Panel>

          <Link
            href="/tanya-data"
            className="flex items-start gap-3 rounded-xl border border-(--emerald-border) bg-(--emerald-tint) px-5 py-4 no-underline transition-colors hover:border-(--emerald-700)"
          >
            <Sparkles size={18} className="shrink-0 mt-0.5 text-(--emerald-700)" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold text-(--emerald-700)">Tanya Data</span>
              <span className="block text-sm text-(--text-secondary)">
                Ajukan pertanyaan dalam bahasa Indonesia, dapatkan grafik dan ringkasannya.
              </span>
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
