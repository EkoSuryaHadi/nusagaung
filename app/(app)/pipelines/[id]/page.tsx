"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { authFetch } from "@/lib/auth-client";
import { timeAgo } from "@/lib/relative-time";
import { statusLabel } from "@/components/ui/StatusBadge";
import ErrorState from "@/components/ui/ErrorState";
import { StepIcon, MedallionLayerBadge, STEP_COLOR_MAP } from "@/components/StepIcon";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { StudioStepCard, type MedallionTier } from "@/components/pipeline/StudioStepCard";
import {
  Play,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Terminal,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Database,
  Calendar,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Workflow,
  Sparkles,
  ShieldAlert,
  Download,
} from "lucide-react";
import CanMutate from "@/components/CanMutate";
import ScheduleEditor from "@/components/ScheduleEditor";
import { useCanMutate } from "@/hooks/useCanMutate";

interface PipelineRun {
  id: number;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  rowsOutput: number | null;
  errorMessage: string | null;
  logs: string | null;
}

interface PipelineStep {
  id: number;
  order: number;
  type: string;
  config: string;
  outputLayer: string | null;
  outputTable: string | null;
}

interface Pipeline {
  isOwner?: boolean;
  id: number;
  name: string;
  description: string | null;
  status: string;
  sourceId: number;
  source: { id: number; name: string; type: string } | null;
  steps: PipelineStep[];
  runs: PipelineRun[];
  schedule: string | null;
  timezone: string;
  scheduleState: { nextRunAt: string | null; lastStatus: string | null; lastError: string | null } | null;
  createdAt: string;
}

function formatDuration(startedAt: string | null, finishedAt: string | null): string {
  if (!startedAt || !finishedAt) return "—";
  const diffMs = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (diffMs < 1000) return `${diffMs}ms`;
  const sec = (diffMs / 1000).toFixed(1);
  return `${sec}s`;
}

export default function PipelineDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<{
    success: boolean;
    message: string;
    rows?: number;
    runId?: number;
    hasQuarantine?: boolean;
  } | null>(null);
  const [expandedLogRunId, setExpandedLogRunId] = useState<number | null>(null);
  const [copiedLog, setCopiedLog] = useState(false);

  useEffect(() => {
    authFetch(`/api/pipelines/${params.id}`)
      .then((r) => {
        if (r.status === 401) {
          router.push("/login");
          return null;
        }
        // 404 berarti tidak ada; selain itu server bermasalah, jangan disebut "tidak ditemukan".
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (d) setPipeline(d);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [params.id, router, reloadKey]);

  async function handleRun() {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await authFetch(`/api/pipelines/${params.id}/run`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        const hasQuarantine = Boolean(data.logs && data.logs.includes("[QUARANTINE]"));
        setRunResult({
          success: true,
          message: `Pipeline berhasil. ${Number(data.rowsOutput || 0).toLocaleString("id-ID")} baris ditulis ke lakehouse.`,
          rows: data.rowsOutput || 0,
          runId: data.id,
          hasQuarantine,
        });
        // Refresh pipeline details to show latest run in history
        const r2 = await authFetch(`/api/pipelines/${params.id}`);
        if (r2.ok) setPipeline(await r2.json());
      } else {
        setRunResult({
          success: false,
          message: data.error || "Execution failed unexpectedly",
        });
      }
    } catch (e: any) {
      setRunResult({
        success: false,
        message: e.message || "Network error occurred",
      });
    } finally {
      setRunning(false);
    }
  }

  const copyLogToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedLog(true);
    setTimeout(() => setCopiedLog(false), 2000);
  };

  const canMutate = useCanMutate();
  const saveSchedule = async (cron: string) => {
    const res = await authFetch(`/api/pipelines/${pipeline?.id}/schedule`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cron }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Jadwal gagal disimpan");
    return data.nextRunAt as string | null;
  };

  const latestRun = useMemo(() => {
    if (!pipeline?.runs || pipeline.runs.length === 0) return null;
    return pipeline.runs[0];
  }, [pipeline]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-10 space-y-6 page-enter">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="skeleton w-48 h-4" />
            <div className="skeleton w-72 h-8" />
          </div>
          <div className="skeleton w-36 h-10 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card p-4 space-y-2">
              <div className="skeleton w-20 h-3" />
              <div className="skeleton w-32 h-6" />
            </div>
          ))}
        </div>
        <div className="card p-6 space-y-4">
          <div className="skeleton w-40 h-5" />
          <div className="skeleton w-full h-24" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto px-6 py-16">
        <ErrorState
          title="Pipeline gagal dimuat"
          onRetry={() => {
            setLoadError(false);
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />
      </div>
    );
  }

  if (!pipeline) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6 page-enter bg-(--bg-root)">
        <div className="card p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-(--danger-tint) border border-(--danger-border) text-(--danger-700) mx-auto flex items-center justify-center">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-xl font-medium text-(--text-primary)">Pipeline Tidak Ditemukan</h2>
          <p className="text-sm text-(--text-muted)">
            Pipeline yang Anda cari tidak ada atau sudah dihapus.
          </p>
          <Link href="/pipelines" className="btn btn-secondary inline-flex">
            ← Kembali ke Pipeline
          </Link>
        </div>
      </div>
    );
  }

  const isPipelineActive = pipeline.status === "ACTIVE";

  return (
    <div className="min-h-screen bg-(--bg-root) flex flex-col page-enter">
      {/* ── Studio Top Header Bar ── */}
      <StudioHeaderBar
        backHref="/pipelines"
        backLabel="Pipeline"
        title={pipeline.name}
        subtitle={
          pipeline.description ||
          `${pipeline.source ? `${pipeline.source.name} • ` : ""}Pipeline #${pipeline.id}`
        }
        badges={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
              isPipelineActive
                ? "bg-(--emerald-tint) text-(--emerald-700) border-(--emerald-border)"
                : "bg-(--bg-sidebar) text-(--text-muted) border-(--border-default)"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPipelineActive ? "bg-(--emerald-700) animate-pulse" : "bg-(--text-muted)"
              }`}
            />
            {statusLabel(pipeline.status)}
          </span>
        }
        actions={
          <>
            <CanMutate><Link
              href={`/pipelines/new?sourceId=${pipeline.sourceId}`}
              className="btn btn-secondary text-xs"
              title="Salin atau buat pipeline baru dari sumber ini"
            >
              Varian Baru
            </Link></CanMutate>

            <CanMutate owner={pipeline.isOwner}><button
              onClick={handleRun}
              disabled={running}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-(--emerald-700) hover:bg-(--emerald-600) disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              {running ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Menjalankan Pipeline...</span>
                </>
              ) : (
                <>
                  <Play size={14} className="fill-current" />
                  <span>Jalankan Pipeline</span>
                </>
              )}
            </button></CanMutate>
          </>
        }
      />

      <div className="max-w-6xl w-full mx-auto px-6 py-7 space-y-7 flex-1">
      <ScheduleEditor
        title="Jadwal pipeline"
        readOnly={!canMutate || pipeline.isOwner === false}
        onSave={saveSchedule}
        schedule={{
          cron: pipeline.schedule ?? "",
          timezone: pipeline.timezone,
          nextRunAt: pipeline.scheduleState?.nextRunAt ?? null,
          lastStatus: pipeline.scheduleState?.lastStatus ?? null,
          lastError: pipeline.scheduleState?.lastError ?? null,
        }}
      />

      {/* ── Metric KPI Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Source */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>Sumber data</span>
            <Database size={14} className="text-(--gold-700)" />
          </div>
          <div className="text-base font-medium text-(--text-primary) truncate">
            {pipeline.source?.name || "Sumber Langsung"}
          </div>
          <div className="text-xs text-(--text-muted) font-mono">
            Tipe: {pipeline.source?.type || "FILE"}
          </div>
        </div>

        {/* KPI 2: Total Steps */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>Langkah</span>
            <Layers size={14} className="text-(--silver-700)" />
          </div>
          <div className="text-xl font-medium text-(--text-primary) font-mono tabular-nums">
            {pipeline.steps.length}
          </div>
          <div className="text-xs text-(--text-muted) font-mono">
            Output: {pipeline.steps[pipeline.steps.length - 1]?.outputLayer || "SILVER"}
          </div>
        </div>

        {/* KPI 3: Last Run Status */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>Eksekusi terakhir</span>
            <Clock size={14} className="text-(--text-muted)" />
          </div>
          <div className="flex items-center gap-2">
            {latestRun?.status === "SUCCESS" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-(--emerald-700) font-mono">
                <CheckCircle2 size={14} /> Berhasil
              </span>
            )}
            {latestRun?.status === "FAILED" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-(--danger-700) font-mono">
                <XCircle size={14} /> Gagal
              </span>
            )}
            {latestRun?.status === "RUNNING" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-(--silver-700) font-mono">
                <Loader2 size={14} className="animate-spin" /> Berjalan
              </span>
            )}
            {!latestRun && (
              <span className="text-xs text-(--text-muted) font-mono">Belum dijalankan</span>
            )}
          </div>
          <div className="text-xs text-(--text-muted)">
            {latestRun?.startedAt ? timeAgo(latestRun.startedAt) : "Belum ada riwayat eksekusi"}
          </div>
        </div>

        {/* KPI 4: Output Rows */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>Baris diproses</span>
            <Sparkles size={14} className="text-(--emerald-700)" />
          </div>
          <div className="text-xl font-medium text-(--text-primary) font-mono tabular-nums">
            {latestRun?.rowsOutput != null
              ? Number(latestRun.rowsOutput).toLocaleString("id-ID")
              : "—"}
          </div>
          <div className="text-xs text-(--text-muted) font-mono">
            Durasi: {latestRun ? formatDuration(latestRun.startedAt, latestRun.finishedAt) : "—"}
          </div>
        </div>
      </div>

      {/* ── Run Result Alert Banner ── */}
      {runResult && (
        <div
          className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
            runResult.success
              ? "bg-(--emerald-tint) border-(--emerald-border) text-(--emerald-700)"
              : "bg-(--danger-tint) border-(--danger-border) text-(--danger-700)"
          }`}
        >
          <div className="flex items-center gap-3">
            {runResult.success ? (
              <CheckCircle2 size={20} className="text-(--emerald-700) shrink-0" />
            ) : (
              <AlertCircle size={20} className="text-(--danger-700) shrink-0" />
            )}
            <div>
              <p className="text-sm font-medium">{runResult.message}</p>
              {runResult.success && (
                <p className="text-xs text-(--emerald-600) mt-0.5">
                  Dataset siap di-query di DuckDB Lakehouse atau dibuat menjadi grafik interaktif.
                </p>
              )}
            </div>
          </div>

          {runResult.success && (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {runResult.hasQuarantine && runResult.runId && (
                <a
                  href={`/api/pipelines/${params.id}/quarantine?runId=${runResult.runId}&format=csv`}
                  download
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium bg-(--bronze-tint) border border-(--bronze-border) text-(--bronze-700) hover:bg-[#FCE5DC] transition-colors"
                  title="Unduh baris yang terisolasi ke karantina (CSV)"
                >
                  <ShieldAlert size={13} className="text-(--bronze-700)" />
                  <span>Karantina (CSV)</span>
                </a>
              )}
              <Link
                href="/lakehouse"
                className="btn btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3"
              >
                <span>Penjelajah Lakehouse</span>
                <ArrowRight size={13} />
              </Link>
              <CanMutate><Link
                href="/dashboards/new"
                className="btn btn-primary text-xs flex items-center gap-1.5 py-1.5 px-3"
              >
                <span>Buat Dashboard</span>
                <ExternalLink size={13} />
              </Link></CanMutate>
            </div>
          )}
        </div>
      )}

      {/* ── Pipeline Steps: Studio Canvas Flow View ── */}
      <div className="rounded-xl border border-(--border-subtle) bg-white overflow-hidden shadow-xs">
        <div className="flex items-center justify-between border-b border-(--border-subtle) bg-(--bg-root) px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Workflow size={18} className="text-(--emerald-700)" />
            <h2 className="text-base font-medium text-(--text-primary)">
              Alur Transformasi ({pipeline.steps.length} Langkah)
            </h2>
          </div>
          <span className="text-xs text-(--text-muted) font-mono">
            Urutan eksekusi: berurutan
          </span>
        </div>

        <div className="studio-canvas p-6">
        {pipeline.steps.length === 0 ? (
          <div className="empty-state py-8">
            <Layers size={28} className="text-(--text-muted)" />
            <h3>Belum ada langkah</h3>
            <p className="text-xs text-(--text-muted)">
              Pipeline ini belum memiliki langkah transformasi.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 md:pl-8 space-y-5 before:absolute before:left-4.75 md:before:left-6.75 before:top-4 before:bottom-4 before:w-0.5 before:bg-(--border-default)">
            {pipeline.steps.map((step, index) => {
              const cfg = (() => {
                try {
                  return JSON.parse(step.config);
                } catch {
                  return {};
                }
              })();
              const colorInfo = STEP_COLOR_MAP[step.type] || {
                text: "text-(--text-secondary)",
                bg: "bg-(--bg-sidebar)",
                border: "border-(--border-default)",
              };

              const paramEntries = Object.entries(cfg).filter(
                ([, v]) => v !== "" && v !== false && v !== null && v !== undefined && (!Array.isArray(v) || v.length > 0)
              );

              const formatParamVal = (key: string, val: any): { display: string; tooltip: string } => {
                if (Array.isArray(val)) {
                  if (key === "fieldMappings") {
                    const details = val.map((m: any) => `${m.sourceCol}${m.targetCol ? `→${m.targetCol}` : ""} (${m.castType || "KEEP"})`).join(", ");
                    return { display: `${val.length} mappings`, tooltip: details };
                  }
                  if (key === "stringTransforms") {
                    const details = val.map((s: any) => `${s.col}:${s.op}`).join(", ");
                    return { display: `${val.length} text rules`, tooltip: details };
                  }
                  if (key === "coalesceRules") {
                    const details = val.map((c: any) => `${c.col}→'${c.defaultValue}'`).join(", ");
                    return { display: `${val.length} coalesce`, tooltip: details };
                  }
                  if (key === "joinKeyMappings") {
                    const details = val.map((m: any) => `${m.leftKey}=${m.rightKey}`).join(", ");
                    return { display: `${val.length} keys`, tooltip: details };
                  }
                  return { display: `${val.length} items`, tooltip: JSON.stringify(val) };
                }
                if (typeof val === "object" && val !== null) {
                  return { display: "configured", tooltip: JSON.stringify(val) };
                }
                if (typeof val === "boolean") {
                  return { display: val ? "Aktif" : "Nonaktif", tooltip: String(val) };
                }
                const str = String(val);
                const display = str.length > 28 ? str.substring(0, 28) + "..." : str;
                return { display, tooltip: str };
              };

              const resolvedTier: MedallionTier | undefined =
                step.outputLayer === "BRONZE" || step.outputLayer === "SILVER" || step.outputLayer === "GOLD"
                  ? step.outputLayer
                  : undefined;

              return (
                <div key={step.id} className="relative flex items-start gap-4 group">
                  {/* Step Order Node on the line */}
                  <div
                    className="absolute -left-6.75 md:-left-8.75 top-3.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-mono font-bold bg-white border-2 border-(--border-strong) text-(--text-secondary) group-hover:border-(--emerald-700) group-hover:text-(--emerald-700) transition-colors"
                  >
                    {index + 1}
                  </div>

                  {/* Step Container Card */}
                  <StudioStepCard
                    className="flex-1"
                    tier={resolvedTier}
                    header={
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center border shrink-0 ${colorInfo.bg} ${colorInfo.border} ${colorInfo.text}`}
                        >
                          <StepIcon type={step.type} size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold tracking-wide text-(--text-primary)">
                              {step.type}
                            </span>
                            {step.outputTable && (
                              <MedallionLayerBadge layer={step.outputLayer} table={step.outputTable} />
                            )}
                          </div>
                          <div className="text-xs text-(--text-muted) mt-0.5">
                            Urutan {step.order} dalam urutan eksekusi
                          </div>
                        </div>
                      </div>
                    }
                  >
                    {paramEntries.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {paramEntries.slice(0, 6).map(([key, val]) => {
                          const { display, tooltip } = formatParamVal(key, val);
                          return (
                            <span
                              key={key}
                              className="px-2 py-0.5 rounded text-xs font-mono bg-(--bg-sidebar) border border-(--border-subtle) text-(--text-secondary)"
                              title={`${key}: ${tooltip}`}
                            >
                              <span className="text-(--text-muted)">{key}:</span>{" "}
                              <span className="text-(--text-primary)">{display}</span>
                            </span>
                          );
                        })}
                        {paramEntries.length > 6 && (
                          <span className="text-xs text-(--text-muted) font-mono">
                            +{paramEntries.length - 6} lagi
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-(--text-muted)">Pengaturan langkah bawaan</div>
                    )}
                  </StudioStepCard>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>

      {/* ── Run History & Execution Console ── */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-(--border-subtle) pb-4">
          <div className="flex items-center gap-2.5">
            <Terminal size={18} className="text-(--text-secondary)" />
            <h2 className="text-base font-medium text-(--text-primary)">Riwayat Eksekusi</h2>
          </div>
          <span className="text-xs text-(--text-muted) font-mono">
            {pipeline.runs.length} Eksekusi Tercatat{pipeline.runs.length !== 1 ? "s" : ""}
          </span>
        </div>

        {pipeline.runs.length === 0 ? (
          <div className="empty-state py-8">
            <Clock size={28} className="text-(--text-muted)" />
            <h3>Belum ada riwayat eksekusi</h3>
            <p className="text-xs text-(--text-muted)">
              Klik &quot;Jalankan Pipeline&quot; untuk menjalankan transformasi pertama.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pipeline.runs.slice(0, 8).map((run) => {
              const isExpanded = expandedLogRunId === run.id;
              const hasLogs = Boolean(run.logs || run.errorMessage);

              return (
                <div
                  key={run.id}
                  className="rounded-lg border border-(--border-subtle) bg-white overflow-hidden transition-all hover:border-(--border-default)"
                >
                  {/* Summary row */}
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      {/* Status badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-mono font-semibold border ${
                          run.status === "SUCCESS"
                            ? "bg-(--emerald-tint) text-(--emerald-700) border-(--emerald-border)"
                            : run.status === "FAILED"
                            ? "bg-(--danger-tint) text-(--danger-700) border-(--danger-border)"
                            : run.status === "RUNNING"
                            ? "bg-(--silver-tint) text-(--silver-700) border-(--silver-border)"
                            : "bg-(--bg-sidebar) text-(--text-muted) border-(--border-default)"
                        }`}
                      >
                        {run.status === "SUCCESS" && <CheckCircle2 size={12} />}
                        {run.status === "FAILED" && <XCircle size={12} />}
                        {run.status === "RUNNING" && <Loader2 size={12} className="animate-spin" />}
                        {statusLabel(run.status)}
                      </span>

                      {/* Run ID & Time */}
                      <span className="font-mono text-(--text-muted)">Run #{run.id}</span>

                      <span className="text-(--text-secondary)">
                        {run.startedAt ? timeAgo(run.startedAt) : "—"}
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      {/* Duration */}
                      <div className="flex items-center gap-1 font-mono text-(--text-muted)">
                        <Clock size={12} />
                        <span>{formatDuration(run.startedAt, run.finishedAt)}</span>
                      </div>

                      {/* Rows Output */}
                      {run.rowsOutput != null && (
                        <div className="font-mono font-medium text-(--emerald-700)">
                          {Number(run.rowsOutput).toLocaleString("id-ID")}{" "}
                          <span className="text-(--text-muted) font-normal">baris</span>
                        </div>
                      )}

                      {/* Quarantine Bad Rows download */}
                      {run.logs?.includes("[QUARANTINE]") && (
                        <a
                          href={`/api/pipelines/${params.id}/quarantine?runId=${run.id}&format=csv`}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2 py-1 rounded bg-(--bronze-tint) border border-(--bronze-border) text-(--bronze-700) hover:bg-[#FCE5DC] text-xs font-mono transition-colors"
                          title="Unduh baris yang terisolasi ke karantina (CSV)"
                        >
                          <ShieldAlert size={12} className="text-(--bronze-700)" />
                          <span>Karantina (CSV)</span>
                        </a>
                      )}

                      {/* Log toggle button */}
                      {hasLogs && (
                        <button
                          onClick={() => setExpandedLogRunId(isExpanded ? null : run.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-(--bg-root) border border-(--border-subtle) text-(--text-secondary) hover:text-(--text-primary) transition-colors cursor-pointer"
                        >
                          <Terminal size={12} />
                          <span>Log</span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expandable Terminal Log Viewer */}
                  {isExpanded && hasLogs && (
                    <div className="border-t border-(--border-subtle) bg-(--bg-sidebar) p-4 font-mono text-xs">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-(--border-default) text-(--text-muted)">
                        <span className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-(--emerald-700)" />
                          <span>Console Execution Log (Run #{run.id})</span>
                        </span>
                        <button
                          onClick={() => copyLogToClipboard(run.logs || run.errorMessage || "")}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-(--border-default) hover:text-(--text-primary) text-(--text-secondary) transition-colors cursor-pointer"
                          title="Salin log"
                        >
                          {copiedLog ? <Check size={12} className="text-(--emerald-700)" /> : <Copy size={12} />}
                          <span>{copiedLog ? "Tersalin" : "Salin"}</span>
                        </button>
                      </div>

                      {run.errorMessage && (
                        <div className="p-2 mb-2 rounded bg-(--danger-tint) border border-(--danger-border) text-(--danger-700)">
                          <strong>Kesalahan:</strong> {run.errorMessage}
                        </div>
                      )}

                      {run.logs ? (
                        <pre className="overflow-x-auto whitespace-pre-wrap text-(--text-primary) max-h-60 leading-relaxed scrollbar-thin">
                          {run.logs}
                        </pre>
                      ) : (
                        <div className="text-(--text-muted) italic">Tidak ada log stdout.</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
