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
      <div className="min-h-[60vh] flex items-center justify-center p-6 page-enter bg-[#FAF8F5]">
        <div className="card p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] mx-auto flex items-center justify-center">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-xl font-medium text-[#1C1B18]">Pipeline Tidak Ditemukan</h2>
          <p className="text-sm text-[#6E685C]">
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
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col page-enter">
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
                ? "bg-[#E6F2EE] text-[#0D5C46] border-[#BCE3D6]"
                : "bg-[#F4F0E8] text-[#6E685C] border-[#DDD6C7]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPipelineActive ? "bg-[#0D5C46] animate-pulse" : "bg-[#6E685C]"
              }`}
            />
            {statusLabel(pipeline.status)}
          </span>
        }
        actions={
          <>
            <CanMutate><Link
              href={`/pipelines/new?sourceId=${pipeline.sourceId}`}
              className="btn btn-secondary text-xs uppercase tracking-wider font-medium"
              title="Salin atau buat pipeline baru dari sumber ini"
            >
              Varian Baru
            </Link></CanMutate>

            <CanMutate owner={pipeline.isOwner}><button
              onClick={handleRun}
              disabled={running}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0D5C46] hover:bg-[#127358] disabled:opacity-60 text-white text-xs uppercase tracking-wider font-semibold shadow-xs transition-colors cursor-pointer"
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
      {/* ── Metric KPI Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Source */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6E685C]">
            <span>Sumber data</span>
            <Database size={14} className="text-[#8F5B14]" />
          </div>
          <div className="text-base font-medium text-[#1C1B18] truncate">
            {pipeline.source?.name || "Sumber Langsung"}
          </div>
          <div className="text-xs text-[#6E685C] font-mono">
            Tipe: {pipeline.source?.type || "FILE"}
          </div>
        </div>

        {/* KPI 2: Total Steps */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6E685C]">
            <span>Langkah</span>
            <Layers size={14} className="text-[#3F4E63]" />
          </div>
          <div className="text-xl font-medium text-[#1C1B18] font-mono tabular-nums">
            {pipeline.steps.length}
          </div>
          <div className="text-xs text-[#6E685C] font-mono">
            Output: {pipeline.steps[pipeline.steps.length - 1]?.outputLayer || "SILVER"}
          </div>
        </div>

        {/* KPI 3: Last Run Status */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6E685C]">
            <span>Eksekusi terakhir</span>
            <Clock size={14} className="text-[#6E685C]" />
          </div>
          <div className="flex items-center gap-2">
            {latestRun?.status === "SUCCESS" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D5C46] font-mono">
                <CheckCircle2 size={14} /> Berhasil
              </span>
            )}
            {latestRun?.status === "FAILED" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42318] font-mono">
                <XCircle size={14} /> Gagal
              </span>
            )}
            {latestRun?.status === "RUNNING" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F4E63] font-mono">
                <Loader2 size={14} className="animate-spin" /> Berjalan
              </span>
            )}
            {!latestRun && (
              <span className="text-xs text-[#6E685C] font-mono">Belum dijalankan</span>
            )}
          </div>
          <div className="text-xs text-[#6E685C]">
            {latestRun?.startedAt ? timeAgo(latestRun.startedAt) : "Belum ada riwayat eksekusi"}
          </div>
        </div>

        {/* KPI 4: Output Rows */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6E685C]">
            <span>Baris diproses</span>
            <Sparkles size={14} className="text-[#0D5C46]" />
          </div>
          <div className="text-xl font-medium text-[#1C1B18] font-mono tabular-nums">
            {latestRun?.rowsOutput != null
              ? Number(latestRun.rowsOutput).toLocaleString("id-ID")
              : "—"}
          </div>
          <div className="text-xs text-[#6E685C] font-mono">
            Durasi: {latestRun ? formatDuration(latestRun.startedAt, latestRun.finishedAt) : "—"}
          </div>
        </div>
      </div>

      {/* ── Run Result Alert Banner ── */}
      {runResult && (
        <div
          className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
            runResult.success
              ? "bg-[#E6F2EE] border-[#BCE3D6] text-[#0D5C46]"
              : "bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]"
          }`}
        >
          <div className="flex items-center gap-3">
            {runResult.success ? (
              <CheckCircle2 size={20} className="text-[#0D5C46] shrink-0" />
            ) : (
              <AlertCircle size={20} className="text-[#B42318] shrink-0" />
            )}
            <div>
              <p className="text-sm font-medium">{runResult.message}</p>
              {runResult.success && (
                <p className="text-xs text-[#127358] mt-0.5">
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
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium bg-[#FDF0EB] border border-[#F3CEBF] text-[#9E472A] hover:bg-[#FCE5DC] transition-colors"
                  title="Unduh baris yang terisolasi ke karantina (CSV)"
                >
                  <ShieldAlert size={13} className="text-[#9E472A]" />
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
      <div className="rounded-xl border border-[#EAE5DA] bg-white overflow-hidden shadow-xs">
        <div className="flex items-center justify-between border-b border-[#EAE5DA] bg-[#FAF8F5] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Workflow size={18} className="text-[#0D5C46]" />
            <h2 className="text-base font-medium text-[#1C1B18]">
              Alur Transformasi ({pipeline.steps.length} Langkah)
            </h2>
          </div>
          <span className="text-xs text-[#6E685C] font-mono">
            Urutan eksekusi: berurutan
          </span>
        </div>

        <div className="studio-canvas p-6">
        {pipeline.steps.length === 0 ? (
          <div className="empty-state py-8">
            <Layers size={28} className="text-[#6E685C]" />
            <h3>Belum ada langkah</h3>
            <p className="text-xs text-[#6E685C]">
              Pipeline ini belum memiliki langkah transformasi.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 md:pl-8 space-y-5 before:absolute before:left-4.75 md:before:left-6.75 before:top-4 before:bottom-4 before:w-0.5 before:bg-[#DDD6C7]">
            {pipeline.steps.map((step, index) => {
              const cfg = (() => {
                try {
                  return JSON.parse(step.config);
                } catch {
                  return {};
                }
              })();
              const colorInfo = STEP_COLOR_MAP[step.type] || {
                text: "text-[#57534A]",
                bg: "bg-[#F4F0E8]",
                border: "border-[#DDD6C7]",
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
                    className="absolute -left-6.75 md:-left-8.75 top-3.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-mono font-bold bg-white border-2 border-[#C7BFA9] text-[#57534A] group-hover:border-[#0D5C46] group-hover:text-[#0D5C46] transition-colors"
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
                            <span className="text-sm font-semibold tracking-wide text-[#1C1B18]">
                              {step.type}
                            </span>
                            {step.outputTable && (
                              <MedallionLayerBadge layer={step.outputLayer} table={step.outputTable} />
                            )}
                          </div>
                          <div className="text-xs text-[#6E685C] mt-0.5">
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
                              className="px-2 py-0.5 rounded text-xs font-mono bg-[#F4F0E8] border border-[#EAE5DA] text-[#57534A]"
                              title={`${key}: ${tooltip}`}
                            >
                              <span className="text-[#6E685C]">{key}:</span>{" "}
                              <span className="text-[#1C1B18]">{display}</span>
                            </span>
                          );
                        })}
                        {paramEntries.length > 6 && (
                          <span className="text-xs text-[#6E685C] font-mono">
                            +{paramEntries.length - 6} lagi
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-[#6E685C]">Pengaturan langkah bawaan</div>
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
        <div className="flex items-center justify-between border-b border-[#EAE5DA] pb-4">
          <div className="flex items-center gap-2.5">
            <Terminal size={18} className="text-[#57534A]" />
            <h2 className="text-base font-medium text-[#1C1B18]">Riwayat Eksekusi</h2>
          </div>
          <span className="text-xs text-[#6E685C] font-mono">
            {pipeline.runs.length} Eksekusi Tercatat{pipeline.runs.length !== 1 ? "s" : ""}
          </span>
        </div>

        {pipeline.runs.length === 0 ? (
          <div className="empty-state py-8">
            <Clock size={28} className="text-[#6E685C]" />
            <h3>Belum ada riwayat eksekusi</h3>
            <p className="text-xs text-[#6E685C]">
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
                  className="rounded-lg border border-[#EAE5DA] bg-white overflow-hidden transition-all hover:border-[#DDD6C7]"
                >
                  {/* Summary row */}
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      {/* Status badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-mono font-semibold border ${
                          run.status === "SUCCESS"
                            ? "bg-[#E6F2EE] text-[#0D5C46] border-[#BCE3D6]"
                            : run.status === "FAILED"
                            ? "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]"
                            : run.status === "RUNNING"
                            ? "bg-[#EEF2F6] text-[#3F4E63] border-[#CFD8E3]"
                            : "bg-[#F4F0E8] text-[#6E685C] border-[#DDD6C7]"
                        }`}
                      >
                        {run.status === "SUCCESS" && <CheckCircle2 size={12} />}
                        {run.status === "FAILED" && <XCircle size={12} />}
                        {run.status === "RUNNING" && <Loader2 size={12} className="animate-spin" />}
                        {statusLabel(run.status)}
                      </span>

                      {/* Run ID & Time */}
                      <span className="font-mono text-[#6E685C]">Run #{run.id}</span>

                      <span className="text-[#57534A]">
                        {run.startedAt ? timeAgo(run.startedAt) : "—"}
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      {/* Duration */}
                      <div className="flex items-center gap-1 font-mono text-[#6E685C]">
                        <Clock size={12} />
                        <span>{formatDuration(run.startedAt, run.finishedAt)}</span>
                      </div>

                      {/* Rows Output */}
                      {run.rowsOutput != null && (
                        <div className="font-mono font-medium text-[#0D5C46]">
                          {Number(run.rowsOutput).toLocaleString("id-ID")}{" "}
                          <span className="text-[#6E685C] font-normal">baris</span>
                        </div>
                      )}

                      {/* Quarantine Bad Rows download */}
                      {run.logs?.includes("[QUARANTINE]") && (
                        <a
                          href={`/api/pipelines/${params.id}/quarantine?runId=${run.id}&format=csv`}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2 py-1 rounded bg-[#FDF0EB] border border-[#F3CEBF] text-[#9E472A] hover:bg-[#FCE5DC] text-xs font-mono transition-colors"
                          title="Unduh baris yang terisolasi ke karantina (CSV)"
                        >
                          <ShieldAlert size={12} className="text-[#9E472A]" />
                          <span>Karantina (CSV)</span>
                        </a>
                      )}

                      {/* Log toggle button */}
                      {hasLogs && (
                        <button
                          onClick={() => setExpandedLogRunId(isExpanded ? null : run.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-[#FAF8F5] border border-[#EAE5DA] text-[#57534A] hover:text-[#1C1B18] transition-colors cursor-pointer"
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
                    <div className="border-t border-[#EAE5DA] bg-[#F4F0E8] p-4 font-mono text-xs">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#DDD6C7] text-[#6E685C]">
                        <span className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#0D5C46]" />
                          <span>Console Execution Log (Run #{run.id})</span>
                        </span>
                        <button
                          onClick={() => copyLogToClipboard(run.logs || run.errorMessage || "")}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#DDD6C7] hover:text-[#1C1B18] text-[#57534A] transition-colors cursor-pointer"
                          title="Salin log"
                        >
                          {copiedLog ? <Check size={12} className="text-[#0D5C46]" /> : <Copy size={12} />}
                          <span>{copiedLog ? "Tersalin" : "Salin"}</span>
                        </button>
                      </div>

                      {run.errorMessage && (
                        <div className="p-2 mb-2 rounded bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318]">
                          <strong>Kesalahan:</strong> {run.errorMessage}
                        </div>
                      )}

                      {run.logs ? (
                        <pre className="overflow-x-auto whitespace-pre-wrap text-[#1C1B18] max-h-60 leading-relaxed scrollbar-thin">
                          {run.logs}
                        </pre>
                      ) : (
                        <div className="text-[#6E685C] italic">Tidak ada log stdout.</div>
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
