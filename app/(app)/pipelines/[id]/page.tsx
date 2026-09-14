"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { authFetch } from "@/lib/auth-client";
import { StepIcon, MedallionLayerBadge, STEP_COLOR_MAP } from "@/components/StepIcon";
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

function timeAgo(dateString: string | null): string {
  if (!dateString) return "Never";
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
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
        return r.json();
      })
      .then((d) => {
        if (d) setPipeline(d);
      })
      .finally(() => setLoading(false));
  }, [params.id, router]);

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
          message: `Pipeline executed successfully. ${data.rowsOutput || 0} rows written to Lakehouse.`,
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

  if (!pipeline) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6 page-enter">
        <div className="card p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 mx-auto flex items-center justify-center">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-xl font-medium text-(--text-primary)">Pipeline Not Found</h2>
          <p className="text-sm text-(--text-muted)">
            The pipeline you are looking for does not exist or has been removed.
          </p>
          <Link href="/pipelines" className="btn btn-secondary inline-flex">
            ← Back to Pipelines
          </Link>
        </div>
      </div>
    );
  }

  const isPipelineActive = pipeline.status === "ACTIVE";

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 page-enter">
      {/* ── Enterprise Header Bar ── */}
      <div className="border-b border-(--border-subtle) pb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            {/* Breadcrumb */}
            <div className="flex items-center gap-2 text-xs font-mono tracking-wide text-(--text-muted)">
              <Link href="/pipelines" className="hover:text-(--gold-400) transition-colors">
                PIPELINES
              </Link>
              <span>/</span>
              {pipeline.source && (
                <>
                  <span className="text-(--text-secondary)">{pipeline.source.name}</span>
                  <span>/</span>
                </>
              )}
              <span className="text-(--text-muted)">#{pipeline.id}</span>
            </div>

            <div className="flex items-center gap-3">
              <h1
                className="text-2xl md:text-3xl font-normal text-(--text-primary)"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {pipeline.name}
              </h1>

              {/* Status Pill with live pulse */}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  isPipelineActive
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                    : "bg-(--bg-elevated) text-(--text-muted) border-(--border-default)"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isPipelineActive ? "bg-emerald-400 animate-pulse" : "bg-(--text-muted)"
                  }`}
                />
                {pipeline.status}
              </span>
            </div>

            {pipeline.description && (
              <p className="text-sm text-(--text-secondary) max-w-2xl font-light">
                {pipeline.description}
              </p>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-3 self-start md:self-auto">
            <Link
              href={`/pipelines/new?sourceId=${pipeline.sourceId}`}
              className="btn btn-secondary text-xs uppercase tracking-wider font-medium"
              title="Clone or create new pipeline from this source"
            >
              New Variant
            </Link>

            <button
              onClick={handleRun}
              disabled={running}
              className="btn btn-primary text-xs uppercase tracking-wider font-semibold shadow-md"
            >
              {running ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Executing Pipeline...</span>
                </>
              ) : (
                <>
                  <Play size={14} className="fill-current" />
                  <span>Run Pipeline</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ── Metric KPI Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Source */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>DATA SOURCE</span>
            <Database size={14} className="text-(--gold-400)" />
          </div>
          <div className="text-base font-medium text-(--text-primary) truncate">
            {pipeline.source?.name || "Inline Source"}
          </div>
          <div className="text-[11px] text-(--text-muted) font-mono">
            Type: {pipeline.source?.type || "FILE"}
          </div>
        </div>

        {/* KPI 2: Total Steps */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>PIPELINE STEPS</span>
            <Layers size={14} className="text-sky-400" />
          </div>
          <div className="text-xl font-medium text-(--text-primary) font-mono tabular-nums">
            {pipeline.steps.length}
          </div>
          <div className="text-[11px] text-(--text-muted) font-mono">
            Output: {pipeline.steps[pipeline.steps.length - 1]?.outputLayer || "SILVER"}
          </div>
        </div>

        {/* KPI 3: Last Run Status */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>LAST EXECUTION</span>
            <Clock size={14} className="text-(--text-muted)" />
          </div>
          <div className="flex items-center gap-2">
            {latestRun?.status === "SUCCESS" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 font-mono">
                <CheckCircle2 size={14} /> SUCCESS
              </span>
            )}
            {latestRun?.status === "FAILED" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400 font-mono">
                <XCircle size={14} /> FAILED
              </span>
            )}
            {latestRun?.status === "RUNNING" && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 font-mono">
                <Loader2 size={14} className="animate-spin" /> RUNNING
              </span>
            )}
            {!latestRun && (
              <span className="text-xs text-(--text-muted) font-mono">NEVER RUN</span>
            )}
          </div>
          <div className="text-[11px] text-(--text-muted)">
            {latestRun?.startedAt ? timeAgo(latestRun.startedAt) : "No execution history"}
          </div>
        </div>

        {/* KPI 4: Output Rows */}
        <div className="card p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--text-muted)">
            <span>PROCESSED ROWS</span>
            <Sparkles size={14} className="text-emerald-400" />
          </div>
          <div className="text-xl font-medium text-(--text-primary) font-mono tabular-nums">
            {latestRun?.rowsOutput != null
              ? Number(latestRun.rowsOutput).toLocaleString("id-ID")
              : "—"}
          </div>
          <div className="text-[11px] text-(--text-muted) font-mono">
            Duration: {latestRun ? formatDuration(latestRun.startedAt, latestRun.finishedAt) : "—"}
          </div>
        </div>
      </div>

      {/* ── Run Result Alert Banner ── */}
      {runResult && (
        <div
          className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
            runResult.success
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
              : "bg-rose-500/10 border-rose-500/25 text-rose-300"
          }`}
        >
          <div className="flex items-center gap-3">
            {runResult.success ? (
              <CheckCircle2 size={20} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle size={20} className="text-rose-400 shrink-0" />
            )}
            <div>
              <p className="text-sm font-medium">{runResult.message}</p>
              {runResult.success && (
                <p className="text-xs text-emerald-400/80 mt-0.5">
                  Your dataset is now ready for querying in DuckDB Lakehouse or building interactive charts.
                </p>
              )}
            </div>
          </div>

          {runResult.success && (
            <div className="flex items-center gap-2 shrink-0">
              {runResult.hasQuarantine && runResult.runId && (
                <a
                  href={`/api/pipelines/${params.id}/quarantine?runId=${runResult.runId}&format=csv`}
                  download
                  className="btn btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3 border-amber-500/30 text-amber-300 hover:bg-amber-500/15"
                  title="Unduh baris yang terisolasi ke karantina (CSV)"
                >
                  <ShieldAlert size={13} className="text-amber-400" />
                  <span>Karantina (CSV)</span>
                </a>
              )}
              <Link
                href="/lakehouse"
                className="btn btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3"
              >
                <span>Lakehouse Explorer</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                href="/dashboards/new"
                className="btn btn-primary text-xs flex items-center gap-1.5 py-1.5 px-3"
              >
                <span>Create Dashboard</span>
                <ExternalLink size={13} />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── Pipeline Steps: Connected Flow View ── */}
      <div className="card p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-(--border-subtle) pb-4">
          <div className="flex items-center gap-2.5">
            <Workflow size={18} className="text-(--gold-400)" />
            <h2 className="text-base font-medium text-(--text-primary)">
              Transformation Flow ({pipeline.steps.length} Steps)
            </h2>
          </div>
          <span className="text-xs text-(--text-muted) font-mono">
            Execution Order: Sequential
          </span>
        </div>

        {pipeline.steps.length === 0 ? (
          <div className="empty-state py-8">
            <Layers size={28} className="text-(--text-muted)" />
            <h3>No steps defined</h3>
            <p className="text-xs text-(--text-muted)">
              This pipeline has no transformation steps configured.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 md:pl-8 space-y-6 before:absolute before:left-4.75 md:before:left-6.75 before:top-4 before:bottom-4 before:w-0.5 before:bg-(--border-default)">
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
                bg: "bg-(--bg-elevated)",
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

              return (
                <div key={step.id} className="relative flex items-start gap-4 group">
                  {/* Step Order Node on the line */}
                  <div
                    className="absolute -left-6.75 md:-left-8.75 top-3 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold bg-(--bg-surface) border-2 border-(--border-strong) text-(--text-muted) group-hover:border-(--gold-500) group-hover:text-(--gold-400) transition-colors"
                  >
                    {index + 1}
                  </div>

                  {/* Step Container Card */}
                  <div className="flex-1 card-raised p-4 transition-all hover:border-(--border-strong)">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {/* Step Type Icon Badge */}
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center border ${colorInfo.bg} ${colorInfo.border} ${colorInfo.text}`}
                        >
                          <StepIcon type={step.type} size={18} />
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold tracking-wide text-(--text-primary)">
                              {step.type}
                            </span>
                            {/* Layer Badge */}
                            <MedallionLayerBadge layer={step.outputLayer} table={step.outputTable} />
                          </div>

                          {/* Quick details */}
                          <div className="text-xs text-(--text-muted) mt-0.5">
                            Order {step.order} in execution sequence
                          </div>
                        </div>
                      </div>

                      {/* Config Params Pill list */}
                      {paramEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 max-w-md sm:justify-end">
                          {paramEntries.slice(0, 4).map(([key, val]) => {
                            const { display, tooltip } = formatParamVal(key, val);
                            return (
                              <span
                                key={key}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-(--bg-surface) border border-(--border-subtle) text-(--text-secondary)"
                                title={`${key}: ${tooltip}`}
                              >
                                <span className="text-(--text-muted)">{key}:</span>{" "}
                                <span className="text-(--text-primary)">{display}</span>
                              </span>
                            );
                          })}
                          {paramEntries.length > 4 && (
                            <span className="text-[10px] text-(--text-muted) font-mono">
                              +{paramEntries.length - 4} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Run History & Execution Console ── */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-(--border-subtle) pb-4">
          <div className="flex items-center gap-2.5">
            <Terminal size={18} className="text-(--text-secondary)" />
            <h2 className="text-base font-medium text-(--text-primary)">Execution History</h2>
          </div>
          <span className="text-xs text-(--text-muted) font-mono">
            {pipeline.runs.length} Recorded Run{pipeline.runs.length !== 1 ? "s" : ""}
          </span>
        </div>

        {pipeline.runs.length === 0 ? (
          <div className="empty-state py-8">
            <Clock size={28} className="text-(--text-muted)" />
            <h3>No execution history</h3>
            <p className="text-xs text-(--text-muted)">
              Click &quot;Run Pipeline&quot; to trigger the first transformation job.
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
                  className="rounded-lg border border-(--border-subtle) bg-(--bg-surface) overflow-hidden transition-all hover:border-(--border-default)"
                >
                  {/* Summary row */}
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      {/* Status badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                          run.status === "SUCCESS"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : run.status === "FAILED"
                            ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                            : run.status === "RUNNING"
                            ? "bg-sky-500/10 text-sky-400 border-sky-500/20"
                            : "bg-(--bg-elevated) text-(--text-muted) border-(--border-default)"
                        }`}
                      >
                        {run.status === "SUCCESS" && <CheckCircle2 size={12} />}
                        {run.status === "FAILED" && <XCircle size={12} />}
                        {run.status === "RUNNING" && <Loader2 size={12} className="animate-spin" />}
                        {run.status}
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
                        <div className="font-mono font-medium text-emerald-400">
                          {Number(run.rowsOutput).toLocaleString("id-ID")}{" "}
                          <span className="text-(--text-muted) font-normal">rows</span>
                        </div>
                      )}

                      {/* Quarantine Bad Rows download */}
                      {run.logs?.includes("[QUARANTINE]") && (
                        <a
                          href={`/api/pipelines/${params.id}/quarantine?runId=${run.id}&format=csv`}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300 hover:bg-amber-500/20 text-[11px] font-mono transition-colors"
                          title="Unduh baris yang terisolasi ke karantina (CSV)"
                        >
                          <ShieldAlert size={12} className="text-amber-400" />
                          <span>Karantina (CSV)</span>
                        </a>
                      )}

                      {/* Log toggle button */}
                      {hasLogs && (
                        <button
                          onClick={() => setExpandedLogRunId(isExpanded ? null : run.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-(--bg-elevated) border border-(--border-subtle) text-(--text-secondary) hover:text-(--text-primary) transition-colors"
                        >
                          <Terminal size={12} />
                          <span>Logs</span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expandable Terminal Log Viewer */}
                  {isExpanded && hasLogs && (
                    <div className="border-t border-(--border-subtle) bg-(--bg-root) p-4 font-mono text-xs">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-(--border-subtle) text-(--text-muted)">
                        <span className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500/80" />
                          <span>Console Execution Log (Run #{run.id})</span>
                        </span>
                        <button
                          onClick={() => copyLogToClipboard(run.logs || run.errorMessage || "")}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-(--bg-elevated) hover:text-(--text-primary) text-(--text-secondary) transition-colors"
                          title="Copy logs to clipboard"
                        >
                          {copiedLog ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                          <span>{copiedLog ? "Copied" : "Copy"}</span>
                        </button>
                      </div>

                      {run.errorMessage && (
                        <div className="p-2 mb-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-300">
                          <strong>Error:</strong> {run.errorMessage}
                        </div>
                      )}

                      {run.logs ? (
                        <pre className="overflow-x-auto whitespace-pre-wrap text-(--text-secondary) max-h-60 leading-relaxed scrollbar-thin">
                          {run.logs}
                        </pre>
                      ) : (
                        <div className="text-(--text-muted) italic">No stdout logs captured.</div>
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
  );
}
