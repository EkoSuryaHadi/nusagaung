"use client";

import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, Printer, Share2, Copy, Check, X, ExternalLink, Globe, RefreshCw, Filter, Calendar, MousePointerClick, Download } from "lucide-react";
import { authFetch, clearAuth } from "@/lib/auth-client";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { WidgetRenderer, type WidgetRenderConfig } from "@/components/dashboard/WidgetRenderer";
import { downloadRowsAsCsv } from "@/lib/formatters";
import type { DateRangeFilter, DateRangePreset, FilterOperator, PageRequest, PagingInfo, TruncationInfo } from "@/lib/dashboard-query";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";

// ── Types ──
interface Widget {
  id: number;
  type: string;
  title: string;
  config: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

interface Dashboard {
  isOwner?: boolean;
  id: number;
  name: string;
  description: string | null;
  widgets: Widget[];
  isPublic?: boolean;
  shareToken?: string | null;
}

interface WidgetBatchResult {
  rows: Record<string, unknown>[];
  truncation?: TruncationInfo;
  paging?: PagingInfo;
  error?: string;
}

interface GlobalFilterItem {
  field: string;
  value: string;
  operator?: FilterOperator;
}

interface AvailableColumn {
  name: string;
  layer: string;
  table: string;
  type?: string;
}

interface DrillDownState {
  open: boolean;
  title: string;
  field: string;
  value: string;
  loading: boolean;
  rows: Record<string, unknown>[];
  error?: string | null;
}

type AutoRefreshInterval = 0 | 15 | 30 | 60 | 300;

function formatTimeHHMMSS(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

// ── Helpers ──
/** Charts that can list many categories are read one page at a time. */
const PAGED_TYPES = ["BAR", "COMBO"];

function parseConfig(c: string): WidgetRenderConfig {
  try {
    const raw = JSON.parse(c) as WidgetRenderConfig;
    if (raw.dataSource && !raw.layer) {
      const [layer, ...rest] = raw.dataSource.split("/");
      raw.layer = (layer || "").toLowerCase();
      raw.table = rest.join("/") || "";
    }
    return raw;
  } catch {
    return {};
  }
}

// ── Sub-components ──

function LoadingSkeleton() {
  return (
    <div className="min-h-screen px-6 py-8" style={{ maxWidth: 1400, margin: "0 auto" }}>
      {/* Header skeleton */}
      <div style={{ marginBottom: 32 }}>
        <div className="skeleton" style={{ width: 120, height: 14, marginBottom: 16 }} />
        <div className="skeleton" style={{ width: 320, height: 36, marginBottom: 8 }} />
        <div className="skeleton" style={{ width: 200, height: 14 }} />
      </div>
      {/* Widget grid skeleton */}
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))" }}
      >
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card" style={{ padding: 24 }}>
            <div className="skeleton" style={{ width: "60%", height: 14, marginBottom: 20 }} />
            <div className="skeleton" style={{ width: "45%", height: 48, marginBottom: 12 }} />
            <div className="skeleton" style={{ width: "35%", height: 12 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

const NOT_FOUND = "NOT_FOUND";

function LoadFailed({ notFound, message, onRetry }: { notFound: boolean; message: string; onRetry: () => void }) {
  return (
    <div className="max-w-xl mx-auto px-6 py-16">
      <ErrorState
        title={notFound ? "Dashboard tidak ditemukan" : "Dashboard gagal dimuat"}
        message={notFound ? "Dashboard ini sudah dihapus atau Anda tidak punya akses." : message}
        onRetry={notFound ? undefined : onRetry}
        action={
          <Link href="/dashboards" className="btn btn-secondary">
            Ke daftar dashboard
          </Link>
        }
      />
    </div>
  );
}

// ── Page ──

export default function DashboardViewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [widgetData, setWidgetData] = useState<Record<string, WidgetBatchResult>>({});
  const [loadingWidgets, setLoadingWidgets] = useState(false);

  // Manual & Auto-Refresh state
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefreshSec, setAutoRefreshSec] = useState<AutoRefreshInterval>(0);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const isFetchingRef = useRef(false);
  const requestSeqRef = useRef(0);
  // Chosen page per widget. A response only counts while its page object is still the current one.
  const pagesRef = useRef<Record<string, PageRequest>>({});
  const loadedScopeRef = useRef("");
  const [busyPages, setBusyPages] = useState<Record<string, boolean>>({});

  // Global Dashboard Filter Bar state
  const [globalFilters, setGlobalFilters] = useState<GlobalFilterItem[]>([]);
  const globalFiltersRef = useRef<GlobalFilterItem[]>([]);
  const [availableColumns, setAvailableColumns] = useState<AvailableColumn[]>([]);
  const [selectedGlobalCol, setSelectedGlobalCol] = useState("");
  const [selectedGlobalOp, setSelectedGlobalOp] = useState<FilterOperator>("eq");
  const [selectedGlobalVal, setSelectedGlobalVal] = useState("");
  const [globalDistinctVals, setGlobalDistinctVals] = useState<string[]>([]);
  const [loadingGlobalDistinct, setLoadingGlobalDistinct] = useState(false);

  // Date Range & Cross-Filter & Drill-Down state (Paket 5)
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset | "">("");
  const [dateRangeField, setDateRangeField] = useState("");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [appliedRange, setAppliedRange] = useState<DateRangeFilter | undefined>();
  const dateRangeRef = useRef<DateRangeFilter | undefined>(undefined);
  const [crossFilterEnabled, setCrossFilterEnabled] = useState(true);
  const [drillDown, setDrillDown] = useState<DrillDownState>({
    open: false,
    title: "",
    field: "",
    value: "",
    loading: false,
    rows: [],
    error: null,
  });

  // Share state
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [isShared, setIsShared] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleToggleShare() {
    if (!dashboard) return;
    setSharing(true);
    try {
      const res = await authFetch(`/api/dashboards/${dashboard.id}/share`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Gagal mengubah status berbagi dashboard");
      const data = await res.json();
      setIsShared(Boolean(data.shared));
      setShareUrl(data.shareUrl || null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gagal memperbarui status publik";
      alert(message);
    } finally {
      setSharing(false);
    }
  }

  function handleCopyShareUrl() {
    if (!shareUrl) return;
    const fullUrl = window.location.origin + shareUrl;
    navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const loadWidgetData = useCallback(
    async (
      d: Dashboard,
      filters: GlobalFilterItem[] = [],
      opts?: { silent?: boolean; dateRange?: DateRangeFilter }
    ) => {
      const dataWidgets = d.widgets.filter((w) => w.type !== "TEXT");
      if (dataWidgets.length === 0) return;
      if (opts?.silent && isFetchingRef.current) return;

      const effectiveDateRange = opts && "dateRange" in opts ? opts.dateRange : dateRangeRef.current;
      // Other filters mean other categories, so every chart starts again at its first page.
      const scope = JSON.stringify([d.id, filters, effectiveDateRange ?? null]);
      if (scope !== loadedScopeRef.current) {
        loadedScopeRef.current = scope;
        pagesRef.current = Object.fromEntries(
          Object.entries(pagesRef.current).map(([id, page]) => [id, { number: 1, size: page.size }])
        );
      }
      const pages = { ...pagesRef.current };
      const reqId = ++requestSeqRef.current;
      isFetchingRef.current = true;
      setRefreshing(true);
      if (!opts?.silent) {
        setLoadingWidgets(true);
      }
      try {
        const res = await authFetch(`/api/dashboards/${d.id}/data`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            widgets: dataWidgets.map((w) => ({
              id: w.id,
              type: w.type,
              config: PAGED_TYPES.includes(w.type)
                ? { ...parseConfig(w.config), page: pages[String(w.id)] ?? { number: 1 } }
                : parseConfig(w.config),
            })),
            globalFilters: filters,
            ...(effectiveDateRange ? { dateRange: effectiveDateRange } : {}),
          }),
        });
        if (!res.ok) {
          if (reqId === requestSeqRef.current && !opts?.silent) {
            let errMsg = `Gagal memuat data widget (HTTP ${res.status})`;
            try {
              const errBody = await res.json();
              if (errBody?.error) errMsg = String(errBody.error);
            } catch {
              // ignore JSON parse errors
            }
            if (reqId !== requestSeqRef.current) return;
            const errorMap: Record<string, WidgetBatchResult> = {};
            for (const w of dataWidgets) {
              errorMap[String(w.id)] = { rows: [], error: errMsg };
            }
            setWidgetData(errorMap);
          }
          return;
        }
        const payload = await res.json();
        if (reqId !== requestSeqRef.current) return;
        const results: Record<string, WidgetBatchResult> = payload.results || {};
        setWidgetData((prev) => {
          const next = { ...results };
          // The viewer turned a page while this was loading: keep the newer page.
          for (const id of Object.keys(next)) {
            if (pages[id] !== pagesRef.current[id] && prev[id]) next[id] = prev[id];
          }
          return next;
        });
        setLastUpdatedAt(formatTimeHHMMSS(new Date()));
      } catch (err: unknown) {
        if (reqId === requestSeqRef.current && !opts?.silent) {
          const errMsg = err instanceof Error ? err.message : "Gagal memuat data widget";
          const errorMap: Record<string, WidgetBatchResult> = {};
          for (const w of dataWidgets) {
            errorMap[String(w.id)] = { rows: [], error: errMsg };
          }
          setWidgetData(errorMap);
        }
      } finally {
        if (reqId === requestSeqRef.current) {
          isFetchingRef.current = false;
          setRefreshing(false);
          setLoadingWidgets(false);
        }
      }
    },
    []
  );

  /** Loads one widget on its own, with the filters now in use. */
  async function fetchWidget(widget: Widget, page?: PageRequest): Promise<WidgetBatchResult> {
    const res = await authFetch(`/api/dashboards/${dashboard?.id}/data`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        widgets: [
          { id: widget.id, type: widget.type, config: { ...parseConfig(widget.config), ...(page ? { page } : {}) } },
        ],
        globalFilters: globalFiltersRef.current,
        ...(dateRangeRef.current ? { dateRange: dateRangeRef.current } : {}),
      }),
    });
    const payload = await res.json().catch(() => null);
    const result: WidgetBatchResult | undefined = payload?.results?.[String(widget.id)];
    if (!res.ok || !result || result.error) {
      throw new Error(result?.error || payload?.error || `Gagal memuat data widget (HTTP ${res.status})`);
    }
    return result;
  }

  async function handlePageChange(widget: Widget, page: PageRequest) {
    const id = String(widget.id);
    const previous = pagesRef.current[id];
    pagesRef.current[id] = page;
    const isCurrent = () => pagesRef.current[id] === page;
    setBusyPages((prev) => ({ ...prev, [id]: true }));
    try {
      const result = await fetchWidget(widget, page);
      if (isCurrent()) setWidgetData((prev) => ({ ...prev, [id]: result }));
    } catch (err: unknown) {
      if (isCurrent()) {
        if (previous) pagesRef.current[id] = previous;
        else delete pagesRef.current[id];
        // The page controls stay, so the viewer can try again.
        const message = err instanceof Error ? err.message : "Gagal memuat halaman";
        setWidgetData((prev) => ({ ...prev, [id]: { ...prev[id], error: message } }));
      }
    } finally {
      setBusyPages((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function handleExportAllPages(widget: Widget) {
    try {
      const { rows } = await fetchWidget(widget);
      downloadRowsAsCsv(rows, widget.title);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Gagal mengunduh CSV");
    }
  }

  const discoverColumns = useCallback(async (d: Dashboard) => {
    const uniqueTables = new Map<string, { layer: string; table: string }>();
    for (const w of d.widgets) {
      if (w.type === "TEXT") continue;
      const cfg = parseConfig(w.config);
      if (cfg.layer && cfg.table) {
        const key = `${cfg.layer}/${cfg.table}`;
        if (!uniqueTables.has(key)) {
          uniqueTables.set(key, { layer: cfg.layer, table: cfg.table });
        }
      }
    }

    if (uniqueTables.size === 0) {
      setAvailableColumns([]);
      return;
    }

    const entries = Array.from(uniqueTables.values());
    const settled = await Promise.allSettled(
      entries.map(async ({ layer, table }) => {
        const res = await authFetch(`/api/lakehouse/${layer}/${table}/schema`);
        if (!res.ok) return [] as AvailableColumn[];
        const data = await res.json();
        const cols = Array.isArray(data?.columns) ? data.columns : [];
        return cols
          .filter((c: { name?: unknown }) => typeof c?.name === "string" && c.name.trim() !== "")
          .map((c: { name: string; type?: string }) => ({ name: c.name, layer, table, type: c.type }));
      })
    );

    const seen = new Set<string>();
    const discovered: AvailableColumn[] = [];
    for (const item of settled) {
      if (item.status !== "fulfilled") continue;
      for (const col of item.value) {
        if (!seen.has(col.name)) {
          seen.add(col.name);
          discovered.push(col);
        }
      }
    }
    setAvailableColumns(discovered);
    const defaultDateCol = discovered.find(
      (c) =>
        /date|time|tgl|waktu|created|timestamp/i.test(c.name) ||
        /date|time/i.test(c.type || "")
    );
    if (defaultDateCol) {
      setDateRangeField((prev) => prev || defaultDateCol.name);
    }
  }, []);

  const syncUrlParams = useCallback(
    (filters: GlobalFilterItem[], dr?: DateRangeFilter) => {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      if (filters.length > 0) {
        url.searchParams.set("gf", JSON.stringify(filters));
      } else {
        url.searchParams.delete("gf");
      }
      if (dr && dr.field && dr.preset) {
        url.searchParams.set("dr", JSON.stringify(dr));
      } else {
        url.searchParams.delete("dr");
      }
      window.history.replaceState({}, "", url.toString());
    },
    []
  );

  useEffect(() => {
    let initialFilters: GlobalFilterItem[] = [];
    let initialDr: DateRangeFilter | undefined;
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      try {
        const rawGf = sp.get("gf");
        if (rawGf) {
          const parsed = JSON.parse(rawGf);
          if (Array.isArray(parsed)) initialFilters = parsed;
        }
      } catch {}
      try {
        const rawDr = sp.get("dr");
        if (rawDr) {
          const parsedDr = JSON.parse(rawDr);
          if (parsedDr?.field && parsedDr?.preset) {
            initialDr = parsedDr;
            setDateRangeField(parsedDr.field);
            setDateRangePreset(parsedDr.preset);
            setCustomFrom(typeof parsedDr.from === "string" ? parsedDr.from : "");
            setCustomTo(typeof parsedDr.to === "string" ? parsedDr.to : "");
          }
        }
      } catch {}
    }

    globalFiltersRef.current = initialFilters;
    dateRangeRef.current = initialDr;
    setAppliedRange(initialDr);
    setGlobalFilters(initialFilters);
    setSelectedGlobalCol("");
    setSelectedGlobalVal("");

    async function init() {
      setLoading(true);
      setError(null);
      try {
        const r = await authFetch("/api/dashboards/" + params.id);
        if (r.status === 401) {
          clearAuth();
          router.push("/login");
          return;
        }
        if (!r.ok && r.status !== 404) {
          throw new Error(`Server sedang bermasalah (HTTP ${r.status}). Coba lagi sebentar lagi.`);
        }
        const d = await r.json();
        if (d && d.name) {
          setDashboard(d);
          setIsShared(Boolean(d.shareToken));
          if (d.shareToken) {
            setShareUrl(`/share/${d.shareToken}`);
          }
          setLoading(false);
          discoverColumns(d);
          await loadWidgetData(d, globalFiltersRef.current);
        } else {
          setError(NOT_FOUND);
          setLoading(false);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Gagal memuat dashboard");
        setLoading(false);
      }
    }
    init();
  }, [params.id, reloadKey, router, discoverColumns, loadWidgetData]);

  // Fetch distinct values when selected global filter column changes
  useEffect(() => {
    setSelectedGlobalVal("");
    if (!selectedGlobalCol) {
      setGlobalDistinctVals([]);
      return;
    }
    const col = availableColumns.find((c) => c.name === selectedGlobalCol);
    if (!col) {
      setGlobalDistinctVals([]);
      return;
    }

    let cancelled = false;
    setLoadingGlobalDistinct(true);
    authFetch(
      `/api/lakehouse/${col.layer}/${col.table}/distinct?column=${encodeURIComponent(col.name)}&limit=100`
    )
      .then((res) => (res.ok ? res.json() : { values: [] }))
      .then((data) => {
        if (cancelled) return;
        const vals = Array.isArray(data?.values) ? data.values.map(String) : [];
        setGlobalDistinctVals(vals);
      })
      .catch(() => {
        if (!cancelled) setGlobalDistinctVals([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingGlobalDistinct(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedGlobalCol, availableColumns]);

  // Auto-Refresh interval (silent background polling)
  useEffect(() => {
    if (autoRefreshSec <= 0 || !dashboard) return;
    const timer = setInterval(() => {
      loadWidgetData(dashboard, globalFiltersRef.current, { silent: true });
    }, autoRefreshSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefreshSec, dashboard, loadWidgetData]);

  function handleApplyGlobalFilter() {
    if (!dashboard || !selectedGlobalCol || !selectedGlobalVal.trim()) return;
    const trimmedVal = selectedGlobalVal.trim();
    const existingIdx = globalFilters.findIndex((f) => f.field === selectedGlobalCol);
    if (existingIdx < 0 && globalFilters.length >= 10) return;
    const nextItem: GlobalFilterItem = {
      field: selectedGlobalCol,
      value: trimmedVal,
      operator: selectedGlobalOp,
    };
    const nextFilters =
      existingIdx >= 0
        ? globalFilters.map((f, i) => (i === existingIdx ? nextItem : f))
        : [...globalFilters, nextItem];
    globalFiltersRef.current = nextFilters;
    setGlobalFilters(nextFilters);
    setSelectedGlobalVal("");
    syncUrlParams(nextFilters, dateRangeRef.current);
    loadWidgetData(dashboard, nextFilters);
  }

  function handleRemoveGlobalFilter(field: string) {
    if (!dashboard) return;
    const nextFilters = globalFilters.filter((f) => f.field !== field);
    globalFiltersRef.current = nextFilters;
    setGlobalFilters(nextFilters);
    syncUrlParams(nextFilters, dateRangeRef.current);
    loadWidgetData(dashboard, nextFilters);
  }

  function handleResetGlobalFilters() {
    if (!dashboard) return;
    globalFiltersRef.current = [];
    dateRangeRef.current = undefined;
    setAppliedRange(undefined);
    setGlobalFilters([]);
    setDateRangePreset("");
    setCustomFrom("");
    setCustomTo("");
    setSelectedGlobalCol("");
    setSelectedGlobalVal("");
    syncUrlParams([], undefined);
    loadWidgetData(dashboard, [], { dateRange: undefined });
  }

  function handleDateRangePresetChange(preset: DateRangePreset | "") {
    setDateRangePreset(preset);
    // Custom dates apply on their own button, once they are filled in.
    if (preset === "custom") return;
    applyDateRange(preset && dateRangeField ? { field: dateRangeField, preset } : undefined);
  }

  const customRangeInvalid = Boolean(customFrom && customTo && customFrom > customTo);

  function handleApplyCustomRange() {
    if (!dateRangeField || customRangeInvalid || (!customFrom && !customTo)) return;
    applyDateRange({
      field: dateRangeField,
      preset: "custom",
      ...(customFrom ? { from: customFrom } : {}),
      ...(customTo ? { to: customTo } : {}),
    });
  }

  function applyDateRange(nextDr: DateRangeFilter | undefined) {
    if (!dashboard) return;
    dateRangeRef.current = nextDr;
    setAppliedRange(nextDr);
    syncUrlParams(globalFiltersRef.current, nextDr);
    loadWidgetData(dashboard, globalFiltersRef.current, { dateRange: nextDr });
  }

  function handleCrossFilterClick(field: string, value: string) {
    if (!dashboard || !crossFilterEnabled || !field) return;
    const existing = globalFiltersRef.current.find(
      (f) => f.field === field && f.value === value && (f.operator || "eq") === "eq"
    );
    const nextFilters = existing
      ? globalFiltersRef.current.filter((f) => f.field !== field)
      : [
          ...globalFiltersRef.current.filter((f) => f.field !== field).slice(0, 9),
          { field, value, operator: "eq" as FilterOperator },
        ];
    globalFiltersRef.current = nextFilters;
    setGlobalFilters(nextFilters);
    syncUrlParams(nextFilters, dateRangeRef.current);
    loadWidgetData(dashboard, nextFilters);
  }

  async function handleDrillDown(widget: Widget, field: string, value: string) {
    if (!dashboard) return;
    setDrillDown({
      open: true,
      title: widget.title,
      field,
      value,
      loading: true,
      rows: [],
      error: null,
    });
    try {
      const res = await authFetch(`/api/dashboards/${dashboard.id}/drilldown`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: parseConfig(widget.config),
          field,
          value,
          globalFilters: globalFiltersRef.current,
          dateRange: dateRangeRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat detail baris");
      setDrillDown((prev) => ({
        ...prev,
        loading: false,
        rows: Array.isArray(data.rows) ? data.rows : [],
      }));
    } catch (err: unknown) {
      setDrillDown((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "Gagal memuat data mentah",
      }));
    }
  }

  // ── Loading ──
  if (loading) return <LoadingSkeleton />;

  // ── Error ──
  if (error || !dashboard) {
    return (
      <LoadFailed
        notFound={error === NOT_FOUND}
        message={error || "Coba muat ulang halaman ini."}
        onRetry={() => setReloadKey((k) => k + 1)}
      />
    );
  }

  const printParams = new URLSearchParams();
  if (globalFilters.length > 0) printParams.set("gf", JSON.stringify(globalFilters));
  if (appliedRange) printParams.set("dr", JSON.stringify(appliedRange));
  const printHref = `/dashboards/${dashboard.id}/print${printParams.size > 0 ? `?${printParams}` : ""}`;

  // ── Render ──
  return (
    <div className="min-h-screen bg-(--bg-root) flex flex-col page-enter">
      {/* ── Studio Top Toolbar ── */}
      <StudioHeaderBar
        backHref="/dashboards"
        backLabel="Dashboard"
        title={dashboard.name}
        subtitle={dashboard.description || undefined}
        actions={
          <>
            {lastUpdatedAt && (
              <span className="text-xs text-(--text-muted) tabular-nums hidden sm:inline">
                Diperbarui {lastUpdatedAt}
              </span>
            )}

            <button
              type="button"
              onClick={() => setCrossFilterEnabled((v) => !v)}
              className={`btn btn-secondary text-xs ${
                crossFilterEnabled ? "border-(--emerald-border) bg-(--emerald-tint) text-(--emerald-700)" : ""
              }`}
              title="Klik bar/slice untuk menyaring seluruh widget"
            >
              <MousePointerClick size={14} />
              Filter silang: {crossFilterEnabled ? "aktif" : "mati"}
            </button>

            <select
              aria-label="Interval muat ulang otomatis"
              value={autoRefreshSec}
              onChange={(e) => setAutoRefreshSec(Number(e.target.value) as AutoRefreshInterval)}
              className="h-8 rounded-lg border border-(--border-default) bg-white px-2.5 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none cursor-pointer"
              title="Interval muat ulang otomatis"
            >
              <option value={0}>Otomatis: Mati</option>
              <option value={15}>Otomatis: 15 dtk</option>
              <option value={30}>Otomatis: 30 dtk</option>
              <option value={60}>Otomatis: 60 dtk</option>
              <option value={300}>Otomatis: 5 mnt</option>
            </select>

            <button
              type="button"
              disabled={refreshing || loadingWidgets}
              onClick={() => loadWidgetData(dashboard, globalFiltersRef.current, { silent: true })}
              className="btn btn-secondary text-xs"
              title="Muat ulang data widget"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin text-(--emerald-700)" : "text-(--emerald-700)"} />
              Muat Ulang
            </button>

            <Link
              href={printHref}
              className="btn btn-secondary text-xs"
              title="Tampilan Cetak / Ekspor PDF"
              target="_blank"
            >
              <Printer size={14} className="text-(--gold-700)" />
              Cetak / PDF
            </Link>

            <CanMutate owner={dashboard.isOwner}><button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className={`btn btn-secondary text-xs ${
                isShared ? "border-(--emerald-border) bg-(--emerald-tint) text-(--emerald-700)" : ""
              }`}
            >
              <Share2 size={14} />
              {isShared ? "Bagikan (Aktif)" : "Bagikan"}
            </button></CanMutate>

            <CanMutate owner={dashboard.isOwner}><Link
              href={`/dashboards/new?edit=${dashboard.id}`}
              className="btn btn-primary text-xs"
            >
              <Pencil size={14} />
              Ubah
            </Link></CanMutate>
          </>
        }
      />

      {/* ── Global Dashboard Filter Bar ── */}
      {availableColumns.length > 0 && (
        <div className="bg-white border-b border-(--border-subtle) px-6 py-2.5">
          <div className="max-w-350 mx-auto flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 mr-1">
              <Filter size={14} className="text-(--emerald-700)" />
              <span className="text-xs font-semibold text-(--text-primary)">Filter Global</span>
            </div>

            {dateRangeField && (
              <div className="inline-flex items-center gap-1.5 mr-2 pr-2.5 border-r border-(--border-subtle)">
                <Calendar size={13} className="text-(--gold-700)" />
                <select
                  aria-label="Pilihan rentang tanggal"
                  value={dateRangePreset}
                  onChange={(e) => handleDateRangePresetChange(e.target.value as DateRangePreset | "")}
                  className="h-8 rounded-lg border border-(--border-default) bg-(--bg-root) px-2 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:bg-white focus:outline-none cursor-pointer"
                >
                  <option value="">Semua Waktu ({dateRangeField})</option>
                  <option value="7d">7 Hari Terakhir</option>
                  <option value="30d">30 Hari Terakhir</option>
                  <option value="90d">90 Hari Terakhir</option>
                  <option value="mtd">Bulan Ini (MTD)</option>
                  <option value="qtd">Kuartal Ini (QTD)</option>
                  <option value="ytd">Tahun Ini (YTD)</option>
                  <option value="custom">Pilih tanggal…</option>
                </select>
                {dateRangePreset === "custom" && (
                  <form
                    className="inline-flex flex-wrap items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleApplyCustomRange();
                    }}
                  >
                    <label className="inline-flex items-center gap-1 text-xs text-(--text-secondary)">
                      Dari
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="h-8 rounded-lg border border-(--border-default) bg-white px-2 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-xs text-(--text-secondary)">
                      Sampai
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="h-8 rounded-lg border border-(--border-default) bg-white px-2 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={customRangeInvalid || (!customFrom && !customTo)}
                      className="h-8 px-3 rounded-lg bg-(--emerald-700) hover:bg-(--emerald-600) disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      Terapkan
                    </button>
                    {customRangeInvalid && (
                      <span role="alert" className="text-xs text-(--danger-700)">
                        Tanggal &quot;Dari&quot; harus sebelum &quot;Sampai&quot;.
                      </span>
                    )}
                  </form>
                )}
              </div>
            )}

            <select
              aria-label="Kolom filter global"
              value={selectedGlobalCol}
              onChange={(e) => setSelectedGlobalCol(e.target.value)}
              className="h-8 rounded-lg border border-(--border-default) bg-(--bg-root) px-2.5 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:bg-white focus:outline-none cursor-pointer"
            >
              <option value="">Pilih kolom…</option>
              {availableColumns.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Operator filter global"
              value={selectedGlobalOp}
              onChange={(e) => setSelectedGlobalOp(e.target.value as FilterOperator)}
              className="h-8 rounded-lg border border-(--border-default) bg-(--bg-root) px-2 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:bg-white focus:outline-none cursor-pointer"
            >
              <option value="eq">=</option>
              <option value="neq">≠</option>
              <option value="gt">&gt;</option>
              <option value="gte">≥</option>
              <option value="lt">&lt;</option>
              <option value="lte">≤</option>
              <option value="contains">Mengandung</option>
            </select>

            {selectedGlobalCol ? (
              loadingGlobalDistinct ? (
                <span className="text-xs text-(--text-muted) px-2">Memuat nilai…</span>
              ) : globalDistinctVals.length > 0 ? (
                <select
                  aria-label="Nilai filter global"
                  value={selectedGlobalVal}
                  onChange={(e) => setSelectedGlobalVal(e.target.value)}
                  className="h-8 rounded-lg border border-(--border-default) bg-(--bg-root) px-2.5 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:bg-white focus:outline-none cursor-pointer max-w-55"
                >
                  <option value="">Pilih nilai…</option>
                  {globalDistinctVals.map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  aria-label="Nilai filter global"
                  value={selectedGlobalVal}
                  onChange={(e) => setSelectedGlobalVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleApplyGlobalFilter();
                  }}
                  placeholder="Ketik nilai filter…"
                  className="h-8 rounded-lg border border-(--border-default) bg-white px-2.5 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none w-44"
                />
              )
            ) : (
              <input aria-label="Nilai filter"
                type="text"
                disabled
                value=""
                placeholder="Pilih kolom dulu"
                className="h-8 rounded-lg border border-(--border-subtle) bg-(--bg-root) px-2.5 text-xs text-(--text-muted) opacity-60 w-40"
              />
            )}

            <button
              type="button"
              onClick={handleApplyGlobalFilter}
              disabled={
                !selectedGlobalCol ||
                !selectedGlobalVal.trim() ||
                (globalFilters.length >= 10 && !globalFilters.some((f) => f.field === selectedGlobalCol))
              }
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-(--emerald-700) hover:bg-(--emerald-600) disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              + Terapkan
            </button>

            {globalFilters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 ml-1">
                {globalFilters.map((f) => (
                  <span
                    key={f.field}
                    className="bg-(--emerald-tint) text-(--emerald-700) border border-(--emerald-border) rounded-full px-2.5 py-1 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <span>
                      {f.field}: <strong>{f.value}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveGlobalFilter(f.field)}
                      aria-label={`Hapus filter ${f.field}`}
                      className="text-(--emerald-700) hover:text-(--danger-700) bg-transparent border-0 p-0 cursor-pointer inline-flex items-center"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={handleResetGlobalFilters}
                  className="text-xs text-(--text-muted) hover:text-(--danger-700) bg-transparent border-0 underline cursor-pointer ml-1"
                >
                  Atur Ulang
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 12-Column Layout-Fidelity Studio Canvas Widget Grid ── */}
      <style>{`
        .dashboard-fidelity-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 1024px) {
          .dashboard-fidelity-grid {
            grid-template-columns: repeat(12, minmax(0, 1fr));
            grid-auto-rows: minmax(96px, auto);
          }
          .dashboard-fidelity-item {
            grid-column: var(--gx) / span var(--gw);
            grid-row: var(--gy) / span var(--gh);
          }
        }
      `}</style>

      <div className="flex-1 studio-canvas">
        <div className="stagger max-w-350 mx-auto px-6 py-7 dashboard-fidelity-grid">
          {dashboard.widgets.map((w) => {
            const cfg = parseConfig(w.config);
            const live = widgetData[String(w.id)];
            const colStart = Math.max(1, Math.min(11, (w.gridX ?? 0) + 1));
            const colSpan = Math.max(2, Math.min(13 - colStart, w.gridW || 4));
            const rowStart = Math.max(1, (w.gridY ?? 0) + 1);
            const rowSpan = Math.max(2, w.gridH || 3);

            const gridStyle = {
              "--gx": String(colStart),
              "--gw": String(colSpan),
              "--gy": String(rowStart),
              "--gh": String(rowSpan),
            } as CSSProperties;

            const widgetDimCol = cfg.groupBy || cfg.xField || "";
            const activeWidgetFilter = widgetDimCol
              ? globalFilters.find((f) => f.field === widgetDimCol)?.value ?? null
              : null;

            return (
              <div key={w.id} className="dashboard-fidelity-item min-w-0" style={gridStyle}>
                <WidgetRenderer
                  type={w.type}
                  title={w.title}
                  config={cfg}
                  rows={live?.rows}
                  loading={w.type !== "TEXT" && loadingWidgets}
                  error={live?.error}
                  truncation={live?.truncation}
                  paging={live?.paging}
                  pagingBusy={busyPages[String(w.id)]}
                  onPageChange={(page) => handlePageChange(w, page)}
                  onExportCsv={live?.paging ? () => handleExportAllPages(w) : undefined}
                  compact={false}
                  onDataPointClick={crossFilterEnabled ? handleCrossFilterClick : undefined}
                  activeFilterValue={activeWidgetFilter}
                  onDrillDown={(field, value) => handleDrillDown(w, field, value)}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Drill-Down Slide-Over Drawer (Paket 5) ── */}
      {drillDown.open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          style={{ background: "rgba(28, 27, 24, 0.35)", backdropFilter: "blur(3px)" }}
          onClick={() => setDrillDown((p) => ({ ...p, open: false }))}
        >
          <div
            className="w-full max-w-3xl bg-white h-full shadow-2xl border-l border-(--border-subtle) flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-(--border-subtle) bg-(--bg-root) flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-(--emerald-700) font-semibold m-0">
                  Drill-Down Data Mentah
                </p>
                <h3 className="text-base font-semibold text-(--text-primary) m-0 mt-0.5">
                  {drillDown.title} — {drillDown.field}:{" "}
                  <span className="text-(--emerald-700)">{drillDown.value}</span>
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {drillDown.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadRowsAsCsv(
                        drillDown.rows,
                        `${drillDown.title}_${drillDown.field}_${drillDown.value}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-(--border-default) bg-white hover:bg-(--bg-sidebar) text-xs font-medium text-(--text-primary) cursor-pointer"
                  >
                    <Download size={13} /> Unduh CSV
                  </button>
                )}
                <button aria-label="Tutup"
                  type="button"
                  onClick={() => setDrillDown((p) => ({ ...p, open: false }))}
                  className="p-1.5 rounded-lg text-(--text-muted) hover:text-(--text-primary) hover:bg-(--border-subtle)/50 bg-transparent border-0 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {drillDown.loading ? (
                <div className="text-xs text-(--text-muted) py-12 text-center">
                  Memuat hingga 100 baris data mentah...
                </div>
              ) : drillDown.error ? (
                <div className="bg-(--danger-tint) border border-(--danger-border) text-(--danger-700) text-xs rounded-lg p-3">
                  {drillDown.error}
                </div>
              ) : drillDown.rows.length === 0 ? (
                <div className="text-xs text-(--text-muted) py-12 text-center">
                  Tidak ada baris data mentah yang cocok.
                </div>
              ) : (
                <div className="overflow-auto border border-(--border-subtle) rounded-lg">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-(--bg-sidebar)">
                        {Object.keys(drillDown.rows[0]).map((col) => (
                          <th
                            key={col}
                            className="text-left font-semibold text-(--text-secondary) px-3 py-2 border-b border-(--border-subtle) whitespace-nowrap"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {drillDown.rows.map((row, idx) => (
                        <tr key={idx} className="border-b border-(--border-subtle) hover:bg-(--bg-root)">
                          {Object.keys(drillDown.rows[0]).map((col) => (
                            <td
                              key={col}
                              className="px-3 py-1.5 text-(--text-primary) whitespace-nowrap max-w-55 truncate"
                              title={row[col] == null ? "" : String(row[col])}
                            >
                              {row[col] == null ? "—" : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Share Modal ── */}
      {shareModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "var(--bg-overlay)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onClick={() => setShareModalOpen(false)}
        >
          <div
            className="card-raised echo-ring"
            style={{
              maxWidth: 520,
              width: "100%",
              padding: "28px",
              background: "var(--bg-elevated)",
              position: "relative",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: "var(--radius-sm)", background: "var(--emerald-tint)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Globe size={18} style={{ color: "var(--emerald-700)" }} />
                </div>
                <div>
                  <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, margin: 0, color: "var(--text-primary)", fontStyle: "italic" }}>
                    Bagikan Dashboard
                  </h3>
                  <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                    Kelola tautan publik hanya-baca (read-only)
                  </p>
                </div>
              </div>
              <button aria-label="Tutup"
                type="button"
                onClick={() => setShareModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "16px 0", borderTop: "1px solid var(--border-subtle)", borderBottom: "1px solid var(--border-subtle)", margin: "16px 0", display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>
                    Akses Publik Tanpa Login
                  </p>
                  <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "var(--text-muted)" }}>
                    Siapapun yang memiliki tautan dapat melihat visualisasi dashboard ini.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sharing}
                  onClick={handleToggleShare}
                  className={isShared ? "btn btn-secondary" : "btn btn-primary"}
                  style={{ fontSize: 12, padding: "6px 14px" }}
                >
                  {sharing ? "Memproses..." : isShared ? "Cabut Akses" : "Aktifkan"}
                </button>
              </div>

              {isShared && shareUrl && (
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", marginBottom: 6 }}>
                    Tautan Publik
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input aria-label="Tautan Publik"
                      type="text"
                      readOnly
                      value={typeof window !== "undefined" ? window.location.origin + shareUrl : shareUrl}
                      style={{
                        flex: 1,
                        padding: "8px 12px",
                        fontSize: 13,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-default)",
                        color: "var(--emerald-700)",
                        fontFamily: "var(--font-mono, monospace)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="btn btn-secondary"
                      style={{ padding: "8px 14px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      {copied ? <Check size={14} style={{ color: "var(--sage-400)" }} /> : <Copy size={14} />}
                      {copied ? "Tersalin!" : "Salin"}
                    </button>
                    <Link
                      href={shareUrl}
                      target="_blank"
                      className="btn btn-ghost"
                      style={{ padding: "8px 10px" }}
                      title="Buka tampilan publik"
                    >
                      <ExternalLink size={14} />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="btn btn-secondary"
                style={{ fontSize: 13, padding: "8px 18px" }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
