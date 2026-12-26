"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Printer, ArrowLeft } from "lucide-react";
import type { TruncationInfo } from "@/lib/dashboard-query";
import { authFetch, clearAuth } from "@/lib/auth-client";
import { WidgetRenderer, type WidgetRenderConfig } from "@/components/dashboard/WidgetRenderer";
import { preloadWidgets } from "@/components/dashboard/widget-registry";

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
  id: number;
  name: string;
  description: string | null;
  widgets: Widget[];
}

interface WidgetBatchResult {
  rows: Record<string, unknown>[];
  truncation?: TruncationInfo;
  error?: string;
}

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

export default function PrintDashboardPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingWidgets, setLoadingWidgets] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [widgetData, setWidgetData] = useState<Record<string, WidgetBatchResult>>({});

  // Optional global filters forwarded from Viewer via ?gf=JSON
  const globalFiltersParam = searchParams.get("gf");
  const dateRangeParam = searchParams.get("dr");

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      try {
        const res = await authFetch(`/api/dashboards/${params.id}`);
        if (res.status === 401) {
          clearAuth();
          router.push("/login");
          return;
        }
        if (!res.ok) {
          throw new Error("Dashboard tidak ditemukan");
        }
        const d: Dashboard = await res.json();
        if (cancelled) return;
        setDashboard(d);
        setLoading(false);

        const dataWidgets = d.widgets.filter((w) => w.type !== "TEXT");
        if (dataWidgets.length === 0) {
          setLoadingWidgets(false);
          return;
        }

        let parsedFilters: { field: string; value: string; operator?: string }[] = [];
        if (globalFiltersParam) {
          try {
            const parsed = JSON.parse(globalFiltersParam);
            if (Array.isArray(parsed)) parsedFilters = parsed;
          } catch {
            // ignore invalid gf query param
          }
        }

        let dateRange: unknown;
        try {
          dateRange = dateRangeParam ? JSON.parse(dateRangeParam) : undefined;
        } catch {
          // ignore invalid dr query param
        }

        await preloadWidgets(dataWidgets.map((w) => w.type));

        // Single safe batch API call (replaces legacy raw-SQL N+1 loop!)
        const batchRes = await authFetch(`/api/dashboards/${d.id}/data`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            widgets: dataWidgets.map((w) => ({
              id: w.id,
              type: w.type,
              config: parseConfig(w.config),
            })),
            globalFilters: parsedFilters,
            dateRange,
          }),
        });

        if (batchRes.ok && !cancelled) {
          const payload = await batchRes.json();
          setWidgetData(payload.results || {});
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Gagal memuat dashboard");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingWidgets(false);
        }
      }
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [params.id, router, globalFiltersParam, dateRangeParam]);

  // Trigger window.print() ONLY after dashboard & ALL widget data have finished loading
  useEffect(() => {
    if (!loading && !loadingWidgets && dashboard && !error) {
      const timer = setTimeout(() => window.print(), 650);
      return () => clearTimeout(timer);
    }
  }, [loading, loadingWidgets, dashboard, error]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white p-8 text-center text-(--text-secondary)">
        Menyiapkan dashboard untuk cetak PDF...
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="min-h-screen bg-white p-8 text-center text-(--danger-700)">
        {error || "Dashboard tidak ditemukan"}
      </div>
    );
  }

  return (
    <div
      className="min-h-screen p-6 print-preview"
      style={{ maxWidth: "100%", background: "#FFFFFF", color: "var(--text-primary)" }}
    >
      <style>{`
        .print-fidelity-grid {
          display: grid;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          grid-auto-rows: minmax(86px, auto);
          gap: 14px;
        }
        .print-fidelity-item {
          grid-column: var(--gx) / span var(--gw);
          grid-row: var(--gy) / span var(--gh);
          break-inside: avoid;
        }
        @media print {
          @page { margin: 1cm; size: A4 landscape; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #FFFFFF !important; }
          .no-print { display: none !important; }
          .print-preview { padding: 0 !important; background: #FFFFFF !important; color: var(--text-primary) !important; }
          .recharts-text { fill: var(--text-secondary) !important; }
          .recharts-cartesian-grid line { stroke: var(--border-subtle) !important; }
          .recharts-tooltip-wrapper { display: none !important; }
        }
      `}</style>

      {/* Non-print action bar */}
      <div className="no-print flex items-center justify-between mb-4 pb-3 border-b border-(--border-subtle)">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-(--text-secondary) hover:text-(--text-primary) bg-transparent border-0 cursor-pointer"
        >
          <ArrowLeft size={14} /> Kembali
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={loadingWidgets}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-(--emerald-700) text-white text-xs font-medium cursor-pointer disabled:opacity-50"
        >
          <Printer size={14} />
          {loadingWidgets ? "Memuat Data Widget..." : "Cetak / Simpan PDF"}
        </button>
      </div>

      {/* Report Header */}
      <div className="border-b border-(--border-subtle) pb-3 mb-5 flex items-end justify-between">
        <div>
          <h1
            className="text-2xl font-medium text-(--text-primary) m-0"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {dashboard.name}
          </h1>
          {dashboard.description && (
            <p className="text-xs text-(--text-muted) mt-1 mb-0">{dashboard.description}</p>
          )}
        </div>
        <div className="text-right text-xs text-(--text-muted)">
          <div>GaungNusa Data Lakehouse</div>
          <div>Dicetak: {new Date().toLocaleString("id-ID")}</div>
        </div>
      </div>

      {/* 12-Column Layout-Fidelity Print Grid */}
      <div className="print-fidelity-grid">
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
            minHeight: Math.max(rowSpan * 86, 170),
          } as CSSProperties;

          return (
            <div
              key={w.id}
              className="print-fidelity-item bg-white border border-(--border-subtle) rounded-xl flex flex-col overflow-hidden"
              style={gridStyle}
            >
              <div className="px-3.5 py-2 border-b border-(--border-subtle) flex items-center justify-between gap-2 bg-(--bg-root) shrink-0">
                <h3 className="text-xs font-semibold text-(--text-primary) m-0 truncate">{w.title}</h3>
                <span className="text-xs font-medium uppercase tracking-wider text-(--text-muted)">
                  {w.type}
                </span>
              </div>
              <div className="flex-1 min-h-0 flex flex-col">
                <WidgetRenderer
                  type={w.type}
                  title={w.title}
                  config={cfg}
                  rows={live?.rows || []}
                  loading={loadingWidgets && w.type !== "TEXT"}
                  error={live?.error || null}
                  truncation={live?.truncation}
                  compact={w.type === "TABLE"}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
