"use client";

import { memo, useEffect, useId, useMemo, useState } from "react";
import { Search, ArrowUpDown, ArrowUp, ArrowDown, AlertCircle, Database, Download } from "lucide-react";
import {
  formatMetricValue,
  downloadRowsAsCsv,
  type NumberFormatMode,
} from "@/lib/formatters";
import {
  BarChart,
  ComposedChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  GAUNG_CHART_COLORS,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";
import { axisFractionDigits } from "@/lib/chart-axis";
import { SafeMarkdown } from "@/components/dashboard/SafeMarkdown";

export type WidgetType =
  | "LINE"
  | "BAR"
  | "PIE"
  | "AREA"
  | "KPI"
  | "TABLE"
  | "TEXT"
  | "COMBO"
  | "GAUGE";

export interface WidgetRenderConfig {
  dataSource?: string;
  layer?: string;
  table?: string;
  xField?: string;
  yField?: string;
  yFields?: string[];
  content?: string;
  color?: string;
  aggregation?: string;
  kpiField?: string;
  groupBy?: string;
  filterField?: string;
  filterValue?: string;
  sortField?: string;
  sortDir?: string;
  numberFormat?: NumberFormatMode | string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  dateGranularity?: string;
  targetValue?: number;
  previousValue?: number;
  orientation?: "vertical" | "horizontal";
  stacked?: boolean;
  donut?: boolean;
}

export interface WidgetRendererProps {
  type: WidgetType | string;
  title: string;
  config: WidgetRenderConfig;
  rows?: Record<string, unknown>[];
  loading?: boolean;
  error?: string | null;
  compact?: boolean;
  showExportCsv?: boolean;
  onDataPointClick?: (field: string, value: string) => void;
  activeFilterValue?: string | null;
  onDrillDown?: (field: string, value: string) => void;
}

const VALID_HEX_REGEX = /^#[0-9a-fA-F]{3,8}$/;
const FULL_TABLE_ROWS_PER_PAGE = 15;
const COMPACT_TABLE_MAX_ROWS = 8;

export function buildWidgetSeriesColors(primaryColor?: string): string[] {
  if (typeof primaryColor === "string" && VALID_HEX_REGEX.test(primaryColor)) {
    const normalized = primaryColor.toLowerCase();
    return [
      primaryColor,
      ...GAUNG_CHART_COLORS.filter((c) => c.toLowerCase() !== normalized),
    ];
  }
  return [...GAUNG_CHART_COLORS];
}

export function formatKpiValue(
  val: unknown,
  opts?: { numberFormat?: NumberFormatMode | string; decimals?: number; prefix?: string; suffix?: string }
): string {
  if (val === null || val === undefined) return "—";
  if (opts && (opts.numberFormat || opts.decimals !== undefined || opts.prefix || opts.suffix)) {
    return formatMetricValue(val, opts);
  }
  if (typeof val === "number") {
    return Number.isNaN(val) ? "—" : val.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  }
  return String(val);
}

function toNumericIfPossible(val: unknown): unknown {
  if (typeof val === "number") return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return val;
}

function hasConfiguredDataSource(config: WidgetRenderConfig): boolean {
  if (typeof config.dataSource === "string" && config.dataSource.trim() !== "") {
    return true;
  }
  return Boolean(config.layer && config.table);
}

function extractKpiRawValue(
  rows: Record<string, unknown>[] | undefined,
  config: WidgetRenderConfig
): unknown {
  if (!rows || rows.length === 0) return null;
  const firstRow = rows[0];
  if (!firstRow) return null;

  const candidateKeys = [
    config.kpiField,
    config.xField,
    "count",
    "value",
  ].filter((k): k is string => Boolean(k));

  for (const key of candidateKeys) {
    if (key in firstRow) {
      return toNumericIfPossible(firstRow[key]);
    }
  }

  const keys = Object.keys(firstRow);
  if (keys.length === 0) return null;
  return toNumericIfPossible(firstRow[keys[0]]);
}

function formatTooltipValue(value: unknown): string {
  if (typeof value === "number") return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  if (value === null || value === undefined) return "—";
  return String(value);
}

function EmptyHint({
  message,
  compact,
}: {
  message: string;
  compact: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center w-full h-full ${
        compact ? "px-3 py-4" : "px-6 py-8"
      }`}
      style={{ minHeight: compact ? 120 : 180 }}
    >
      <Database size={compact ? 18 : 22} className="text-(--text-muted) opacity-60 mb-2" />
      <p className="text-xs text-(--text-muted) m-0">{message}</p>
    </div>
  );
}

function WidgetTableBody({
  rows,
  compact,
}: {
  rows: Record<string, unknown>[];
  compact: boolean;
}) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | null>(null);
  const [page, setPage] = useState(1);

  const columns = useMemo(
    () => (rows.length > 0 ? Object.keys(rows[0]) : []),
    [rows]
  );

  const filtered = useMemo(() => {
    if (compact || !search.trim()) return rows;
    const term = search.trim().toLowerCase();
    return rows.filter((row) =>
      columns.some((col) => {
        const val = row[col];
        return val != null && String(val).toLowerCase().includes(term);
      })
    );
  }, [rows, columns, search, compact]);

  const sorted = useMemo(() => {
    if (compact || !sortKey || !sortDir) return filtered;
    return [...filtered].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return sortDir === "asc" ? -1 : 1;
      if (bVal == null) return sortDir === "asc" ? 1 : -1;

      const aNum = Number(aVal);
      const bNum = Number(bVal);
      const aIsNum = Number.isFinite(aNum) && aVal !== "";
      const bIsNum = Number.isFinite(bNum) && bVal !== "";

      const cmp =
        aIsNum && bIsNum
          ? aNum - bNum
          : String(aVal).localeCompare(String(bVal), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir, compact]);

  const handleSort = (col: string) => {
    if (sortKey === col) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortKey(null);
        setSortDir(null);
      }
    } else {
      setSortKey(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  if (compact) {
    const previewRows = rows.slice(0, COMPACT_TABLE_MAX_ROWS);
    return (
      <div className="h-full w-full overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-(--bg-sidebar) sticky top-0 z-10">
              {columns.map((col) => (
                <th
                  key={col}
                  className="text-left font-semibold text-(--text-secondary) px-2.5 py-2 border-b border-(--border-subtle) whitespace-nowrap"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                className="border-b border-(--border-subtle) hover:bg-(--bg-root) transition-colors"
              >
                {columns.map((col) => {
                  const val = row[col];
                  return (
                    <td
                      key={col}
                      className="px-2.5 py-1.5 text-(--text-primary) whitespace-nowrap max-w-45 truncate"
                      title={val == null ? "" : String(val)}
                    >
                      {val == null ? "—" : formatTooltipValue(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(sorted.length / FULL_TABLE_ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = sorted.slice(
    (safePage - 1) * FULL_TABLE_ROWS_PER_PAGE,
    safePage * FULL_TABLE_ROWS_PER_PAGE
  );

  return (
    <div className="flex flex-col h-full w-full">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-(--border-subtle) bg-(--bg-root)">
        <div className="relative flex-1 max-w-xs">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--text-muted) pointer-events-none"
          />
          <input aria-label="Cari data di tabel"
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari data..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white border border-(--border-subtle) text-(--text-primary) placeholder:text-(--text-muted) focus:outline-none focus:border-(--emerald-700)"
          />
        </div>
        <span className="text-xs text-(--text-muted) whitespace-nowrap">
          {sorted.length.toLocaleString("id-ID")} baris
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-(--bg-sidebar) sticky top-0 z-10">
              {columns.map((col) => {
                const isActive = sortKey === col;
                return (
                  <th
                    key={col}
                    className="text-left font-semibold text-(--text-secondary) px-3 py-2.5 border-b border-(--border-subtle) whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col)}
                      className="inline-flex items-center gap-1 text-left font-semibold text-(--text-secondary) hover:text-(--text-primary) cursor-pointer bg-transparent border-0 p-0"
                    >
                      <span>{col}</span>
                      {isActive && sortDir === "asc" ? (
                        <ArrowUp size={12} className="text-(--emerald-700)" />
                      ) : isActive && sortDir === "desc" ? (
                        <ArrowDown size={12} className="text-(--emerald-700)" />
                      ) : (
                        <ArrowUpDown size={11} className="text-(--text-muted) opacity-60" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(columns.length, 1)}
                  className="px-4 py-8 text-center text-xs text-(--text-muted)"
                >
                  Tidak ada baris yang cocok dengan pencarian.
                </td>
              </tr>
            ) : (
              pagedRows.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className="border-b border-(--border-subtle) hover:bg-(--bg-root) transition-colors"
                >
                  {columns.map((col) => {
                    const val = row[col];
                    return (
                      <td
                        key={col}
                        className="px-3 py-2 text-(--text-primary) whitespace-nowrap max-w-65 truncate"
                        title={val == null ? "" : String(val)}
                      >
                        {val == null ? "—" : formatTooltipValue(val)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-(--border-subtle) bg-(--bg-root) text-xs text-(--text-secondary)">
          <span>
            {(safePage - 1) * FULL_TABLE_ROWS_PER_PAGE + 1}–
            {Math.min(safePage * FULL_TABLE_ROWS_PER_PAGE, sorted.length)} dari{" "}
            {sorted.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="px-2.5 py-1 rounded-md border border-(--border-subtle) bg-white text-(--text-primary) disabled:opacity-45 disabled:cursor-not-allowed hover:bg-(--bg-sidebar) cursor-pointer text-xs"
            >
              Sebelumnya
            </button>
            <span className="px-2 text-xs font-medium text-(--text-secondary)">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="px-2.5 py-1 rounded-md border border-(--border-subtle) bg-white text-(--text-primary) disabled:opacity-45 disabled:cursor-not-allowed hover:bg-(--bg-sidebar) cursor-pointer text-xs"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function WidgetRendererInner({
  type,
  title,
  config,
  rows = [],
  loading = false,
  error = null,
  compact = false,
  showExportCsv,
  onDataPointClick,
  activeFilterValue,
  onDrillDown,
}: WidgetRendererProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const rawGradientId = useId();
  const gradientPrefix = `gaung-area-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const normalizedType = (type || "").toUpperCase();
  const seriesColors = useMemo(
    () => buildWidgetSeriesColors(config.color),
    [config.color]
  );
  const primaryColor = seriesColors[0];
  const hasSource = hasConfiguredDataSource(config);
  const hasCustomFormat = Boolean(
    (config.numberFormat && config.numberFormat !== "standard") ||
      config.decimals !== undefined ||
      config.prefix ||
      config.suffix
  );
  const formatVal = (val: unknown) =>
    hasCustomFormat
      ? formatMetricValue(val, {
          numberFormat: config.numberFormat,
          decimals: config.decimals,
          prefix: config.prefix,
          suffix: config.suffix,
        })
      : formatTooltipValue(val);
  const { chartData, xKey, seriesKeys, isMultiSeries } = useMemo(() => {
    if (!rows || rows.length === 0) {
      return {
        chartData: [] as Record<string, unknown>[],
        xKey: "name",
        seriesKeys: [] as string[],
        isMultiSeries: false,
      };
    }

    const firstRow = rows[0];
    const allKeys = Object.keys(firstRow);
    const resolvedXKey =
      "name" in firstRow
        ? "name"
        : config.groupBy && config.groupBy in firstRow
        ? config.groupBy
        : config.xField && config.xField in firstRow
        ? config.xField
        : allKeys[0] || "name";

    const resolvedSeriesKeys = allKeys.filter((k) => k !== resolvedXKey);
    const effectiveSeriesKeys =
      resolvedSeriesKeys.length > 0 ? resolvedSeriesKeys : ["value"];

    const normalizedRows = rows.map((row) => {
      const next: Record<string, unknown> = { ...row };
      for (const k of effectiveSeriesKeys) {
        if (k in next) {
          next[k] = toNumericIfPossible(next[k]);
        }
      }
      return next;
    });

    return {
      chartData: normalizedRows,
      xKey: resolvedXKey,
      seriesKeys: effectiveSeriesKeys,
      isMultiSeries: effectiveSeriesKeys.length > 1,
    };
  }, [rows, config.groupBy, config.xField]);

  const axisDecimals = useMemo(
    () => axisFractionDigits(chartData.flatMap((row) => seriesKeys.map((key) => Number(row[key] ?? NaN)))),
    [chartData, seriesKeys]
  );
  const formatAxisTick = (val: unknown) =>
    hasCustomFormat
      ? formatMetricValue(val, {
          numberFormat: config.numberFormat,
          decimals: config.decimals ?? (config.numberFormat === "compact" ? axisDecimals : undefined),
          prefix: config.prefix,
          suffix: config.suffix,
        })
      : typeof val === "number"
      ? val.toLocaleString("id-ID", { notation: "compact", maximumFractionDigits: axisDecimals })
      : String(val ?? "");

  const pieData = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    const firstRow = rows[0];
    const keys = Object.keys(firstRow);
    const nameKey =
      "name" in firstRow
        ? "name"
        : config.groupBy && config.groupBy in firstRow
        ? config.groupBy
        : config.xField && config.xField in firstRow
        ? config.xField
        : keys[0] || "name";
    const valueKey =
      "value" in firstRow
        ? "value"
        : config.yField && config.yField in firstRow
        ? config.yField
        : keys.find((k) => k !== nameKey) || "value";

    return rows.map((row, idx) => {
      const rawVal = row[valueKey];
      const numericVal = Number(rawVal);
      return {
        name: row[nameKey] == null ? "—" : String(row[nameKey]),
        value: Number.isFinite(numericVal) ? numericVal : 0,
        fill: seriesColors[idx % seriesColors.length],
      };
    });
  }, [rows, config.groupBy, config.xField, config.yField, seriesColors]);

  const renderBody = () => {
    if (loading) {
      return (
        <div
          className={`flex flex-col justify-center gap-3 w-full h-full ${
            compact ? "p-3" : "p-5"
          }`}
          style={{ minHeight: compact ? 120 : 180 }}
        >
          <div className="skeleton" style={{ width: "42%", height: 14 }} />
          <div className="skeleton" style={{ width: "100%", height: compact ? 84 : 140 }} />
          <div className="skeleton" style={{ width: "65%", height: 12 }} />
        </div>
      );
    }

    if (error) {
      return (
        <div className={`w-full h-full flex items-center justify-center ${compact ? "p-3" : "p-5"}`}>
          <div className="w-full bg-(--danger-tint) text-(--danger-700) border border-(--danger-border) rounded-lg p-3 text-xs flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5 text-(--danger-700)" />
            <span className="wrap-break-word">{error}</span>
          </div>
        </div>
      );
    }

    if (normalizedType === "TEXT") {
      return (
        <div className={`w-full h-full overflow-auto ${compact ? "p-3" : "p-5"}`}>
          {config.content && config.content.trim().length > 0 ? (
            <SafeMarkdown content={config.content} />
          ) : (
            <p className="text-xs italic text-(--text-muted) m-0">
              Belum ada teks narasi. Tulis ringkasan atau catatan Markdown di panel properti.
            </p>
          )}
        </div>
      );
    }

    if (normalizedType === "GAUGE") {
      if (!hasSource && rows.length === 0) {
        return <EmptyHint message="Pilih sumber data, kolom metrik & target" compact={compact} />;
      }
      const rawValue = extractKpiRawValue(rows, config);
      const numVal = typeof rawValue === "number" ? rawValue : Number(rawValue);
      const safeNum = Number.isFinite(numVal) ? numVal : 0;
      const target =
        typeof config.targetValue === "number" && config.targetValue > 0
          ? config.targetValue
          : Math.max(safeNum, 100);
      const pct = Math.min(100, Math.max(0, Math.round((safeNum / target) * 100)));
      const arcLength = Math.PI * 64;
      const dashOffset = arcLength * (1 - pct / 100);

      return (
        <div className="w-full h-full flex flex-col items-center justify-center px-4 py-3">
          <svg viewBox="0 0 160 95" className={compact ? "w-36 h-24" : "w-48 h-28"}>
            <path
              d="M 16 80 A 64 64 0 0 1 144 80"
              fill="none"
              stroke="#EAE5DA"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M 16 80 A 64 64 0 0 1 144 80"
              fill="none"
              stroke={primaryColor}
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={arcLength}
              strokeDashoffset={dashOffset}
            />
            <text
              x="80"
              y="72"
              textAnchor="middle"
              fill="#1C1B18"
              style={{ fontSize: 22, fontWeight: 600, fontFamily: "var(--font-display)" }}
            >
              {pct}%
            </text>
          </svg>
          <p className="text-sm font-semibold text-(--text-primary) m-0">
            {formatKpiValue(rawValue, {
              numberFormat: config.numberFormat,
              decimals: config.decimals,
              prefix: config.prefix,
              suffix: config.suffix,
            })}
          </p>
          <p className="text-xs text-(--text-muted) m-0 mt-0.5">
            Target: {formatVal(target)}
          </p>
        </div>
      );
    }

    if (normalizedType === "KPI") {
      if (!hasSource && rows.length === 0) {
        return <EmptyHint message="Pilih sumber data & kolom" compact={compact} />;
      }
      const rawValue = extractKpiRawValue(rows, config);
      const formatted = formatKpiValue(rawValue, {
        numberFormat: config.numberFormat,
        decimals: config.decimals,
        prefix: config.prefix,
        suffix: config.suffix,
      });
      const numVal = typeof rawValue === "number" ? rawValue : Number(rawValue);
      const hasTarget =
        typeof config.targetValue === "number" &&
        Number.isFinite(config.targetValue) &&
        config.targetValue > 0 &&
        Number.isFinite(numVal);
      const targetPct = hasTarget
        ? Math.min(100, Math.max(0, Math.round((numVal / config.targetValue!) * 100)))
        : 0;
      const hasPrev =
        typeof config.previousValue === "number" &&
        Number.isFinite(config.previousValue) &&
        config.previousValue !== 0 &&
        Number.isFinite(numVal);
      const deltaPct = hasPrev
        ? ((numVal - config.previousValue!) / Math.abs(config.previousValue!)) * 100
        : null;

      return (
        <div
          className={`w-full h-full flex flex-col justify-center ${
            compact ? "px-4 py-3" : "px-6 py-5"
          }`}
        >
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <p
              className="m-0 leading-tight font-medium tracking-tight truncate"
              style={{
                fontFamily: "var(--font-display)",
                fontSize: compact ? 34 : 44,
                color: primaryColor,
              }}
              title={formatted}
            >
              {formatted}
            </p>
            {deltaPct !== null && (
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  deltaPct >= 0
                    ? "bg-(--emerald-tint) text-(--emerald-700)"
                    : "bg-(--danger-tint) text-(--danger-700)"
                }`}
              >
                {deltaPct >= 0 ? "▲" : "▼"} {Math.abs(deltaPct).toFixed(1)}%
              </span>
            )}
          </div>
          {hasTarget ? (
            <div className="mt-3 w-full">
              <div className="flex items-center justify-between text-xs text-(--text-secondary) mb-1">
                <span>Target: {formatVal(config.targetValue)}</span>
                <span className="font-semibold text-(--emerald-700)">{targetPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-(--bg-sidebar) overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${targetPct}%`, backgroundColor: primaryColor }}
                />
              </div>
            </div>
          ) : (
            <div
              className="mt-3 rounded-full"
              style={{
                width: 44,
                height: 3,
                backgroundColor: primaryColor === "#0D5C46" ? "#E6F2EE" : primaryColor,
                opacity: primaryColor === "#0D5C46" ? 1 : 0.25,
              }}
            />
          )}
          {config.aggregation && config.kpiField && (
            <p className="mt-2 mb-0 text-xs text-(--text-muted) truncate">
              {config.aggregation.toUpperCase()}({config.kpiField})
            </p>
          )}
        </div>
      );
    }

    if (normalizedType === "TABLE") {
      if (!hasSource && rows.length === 0) {
        return <EmptyHint message="Pilih sumber data & kolom" compact={compact} />;
      }
      if (rows.length === 0) {
        return <EmptyHint message="Belum ada data untuk ditampilkan" compact={compact} />;
      }
      if (!mounted) {
        return <div className="w-full h-full min-h-35" />;
      }
      return <WidgetTableBody rows={rows} compact={compact} />;
    }

    if (
      normalizedType === "BAR" ||
      normalizedType === "LINE" ||
      normalizedType === "AREA" ||
      normalizedType === "PIE" ||
      normalizedType === "COMBO"
    ) {
      if (!hasSource && rows.length === 0) {
        return <EmptyHint message="Pilih sumber data & kolom" compact={compact} />;
      }
      if (rows.length === 0) {
        return <EmptyHint message="Belum ada data untuk ditampilkan" compact={compact} />;
      }
      if (!mounted) {
        return <div className="w-full h-full min-h-35" />;
      }

      const chartMinHeight = compact ? 140 : 240;
      const chartWrapperClass = `w-full h-full flex-1 ${
        compact ? "p-2 min-h-[140px]" : "px-3 py-4 min-h-[240px]"
      }`;

      if (normalizedType === "PIE") {
        const clickField = config.groupBy || config.xField || "";
        const isDonut = config.donut !== false;
        const pieTotal = pieData.reduce((acc, item) => acc + item.value, 0);
        return (
          <div className={`${chartWrapperClass} relative`}>
            <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={isDonut ? "56%" : "0%"}
                  outerRadius="80%"
                  paddingAngle={2}
                  dataKey="value"
                  nameKey="name"
                  onClick={(entry: any) => {
                    if (onDataPointClick && clickField && entry?.name != null) {
                      onDataPointClick(clickField, String(entry.name));
                    }
                  }}
                  style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
                >
                  {pieData.map((entry, idx) => {
                    const isDimmed =
                      Boolean(activeFilterValue) &&
                      String(entry.name) !== String(activeFilterValue);
                    return (
                      <Cell
                        key={idx}
                        fill={seriesColors[idx % seriesColors.length]}
                        fillOpacity={isDimmed ? 0.35 : 1}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                    );
                  })}
                </Pie>
                <Tooltip
                  contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                  formatter={(value: unknown) => [formatVal(value), ""]}
                />
                <Legend
                  wrapperStyle={{ fontSize: 12, color: "#57534A" }}
                  iconType="circle"
                />
              </PieChart>
            </ResponsiveContainer>
            {isDonut && !compact && pieData.length > 0 && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-5">
                <span className="text-xs uppercase tracking-wider text-(--text-muted)">Total</span>
                <span className="text-sm font-semibold text-(--text-primary)">{formatVal(pieTotal)}</span>
              </div>
            )}
          </div>
        );
      }

      if (normalizedType === "COMBO") {
        const barKey = seriesKeys[0] || "value";
        const lineKeys = seriesKeys.slice(1);
        return (
          <div className={chartWrapperClass}>
            <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey={xKey}
                  tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                  axisLine={{ stroke: CHART_GRID_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatAxisTick}
                />
                {lineKeys.length > 0 && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisTick}
                  />
                )}
                <Tooltip
                  contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                  formatter={(value: unknown, name: unknown) => [
                    formatVal(value),
                    name && name !== "value" ? String(name) : "",
                  ]}
                />
                <Bar
                  yAxisId="left"
                  dataKey={barKey}
                  name={barKey}
                  fill={seriesColors[0]}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={42}
                />
                {lineKeys.map((lk, idx) => (
                  <Line
                    key={lk}
                    yAxisId="right"
                    type="monotone"
                    dataKey={lk}
                    name={lk}
                    stroke={seriesColors[(idx + 1) % seriesColors.length]}
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: seriesColors[(idx + 1) % seriesColors.length] }}
                  />
                ))}
                <Legend
                  wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
                  iconType="circle"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        );
      }

      if (normalizedType === "BAR") {
        const clickField = config.groupBy || config.xField || "";
        const isHorizontal = config.orientation === "horizontal";
        const stackId = config.stacked && isMultiSeries ? "stack" : undefined;
        const handleBarClick = (entry: any) => {
          const val = entry?.payload?.[xKey] ?? entry?.[xKey];
          if (onDataPointClick && clickField && val != null) {
            onDataPointClick(clickField, String(val));
          }
        };
        return (
          <div className={chartWrapperClass}>
            <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
              <BarChart
                data={chartData}
                layout={isHorizontal ? "vertical" : "horizontal"}
                margin={{ top: 8, right: 16, left: isHorizontal ? 16 : 4, bottom: compact ? 4 : 16 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={CHART_GRID_STROKE}
                  vertical={isHorizontal}
                  horizontal={!isHorizontal}
                />
                {isHorizontal ? (
                  <>
                    <XAxis
                      type="number"
                      tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatAxisTick}
                    />
                    <YAxis
                      type="category"
                      dataKey={xKey}
                      width={90}
                      tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                      axisLine={{ stroke: CHART_GRID_STROKE }}
                      tickLine={false}
                    />
                  </>
                ) : (
                  <>
                    <XAxis
                      dataKey={xKey}
                      tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                      axisLine={{ stroke: CHART_GRID_STROKE }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      domain={["auto", "auto"]}
                      tickFormatter={formatAxisTick}
                    />
                  </>
                )}
                <Tooltip
                  contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                  formatter={(value: unknown, name: unknown) => [
                    formatVal(value),
                    name && name !== "value" ? String(name) : "",
                  ]}
                />
                {isMultiSeries ? (
                  seriesKeys.map((key, idx) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      name={key}
                      stackId={stackId}
                      fill={seriesColors[idx % seriesColors.length]}
                      radius={isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                      maxBarSize={42}
                      onClick={handleBarClick}
                      style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
                    />
                  ))
                ) : (
                  <Bar
                    dataKey={seriesKeys[0] || "value"}
                    fill={primaryColor}
                    radius={isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                    maxBarSize={56}
                    onClick={handleBarClick}
                    style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
                  >
                    {chartData.map((entry, idx) => {
                      const barColor = seriesColors[idx % seriesColors.length];
                      const isDimmed =
                        Boolean(activeFilterValue) &&
                        String(entry[xKey]) !== String(activeFilterValue);
                      return (
                        <Cell
                          key={idx}
                          fill={barColor}
                          fillOpacity={isDimmed ? 0.3 : 1}
                        />
                      );
                    })}
                  </Bar>
                )}
                {isMultiSeries && (
                  <Legend
                    wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
                    iconType="circle"
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        );
      }

      if (normalizedType === "LINE") {
        return (
          <div className={chartWrapperClass}>
            <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
              <LineChart
                data={chartData}
                margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={CHART_GRID_STROKE}
                  vertical={false}
                />
                <XAxis
                  dataKey={xKey}
                  tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                  axisLine={{ stroke: CHART_GRID_STROKE }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  domain={["auto", "auto"]}
                  tickFormatter={formatAxisTick}
                />
                <Tooltip
                  contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                  formatter={(value: unknown, name: unknown) => [
                    formatVal(value),
                    name && name !== "value" ? String(name) : "",
                  ]}
                />
                {isMultiSeries ? (
                  seriesKeys.map((key, idx) => {
                    const strokeColor = seriesColors[idx % seriesColors.length];
                    return (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={key}
                        stroke={strokeColor}
                        strokeWidth={2}
                        dot={{ r: compact ? 2.5 : 3.5, fill: strokeColor }}
                        activeDot={{ r: 5 }}
                      />
                    );
                  })
                ) : (
                  <Line
                    type="monotone"
                    dataKey={seriesKeys[0] || "value"}
                    stroke={primaryColor}
                    strokeWidth={2.25}
                    dot={{ r: compact ? 3 : 4, fill: primaryColor }}
                    activeDot={{ r: 5 }}
                  />
                )}
                {isMultiSeries && (
                  <Legend
                    wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
                    iconType="circle"
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      }

      // AREA
      return (
        <div className={chartWrapperClass}>
          <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
            >
              <defs>
                {isMultiSeries ? (
                  seriesKeys.map((key, idx) => {
                    const color = seriesColors[idx % seriesColors.length];
                    return (
                      <linearGradient
                        key={key}
                        id={`${gradientPrefix}-${idx}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop offset="5%" stopColor={color} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                      </linearGradient>
                    );
                  })
                ) : (
                  <linearGradient
                    id={`${gradientPrefix}-single`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor={primaryColor} stopOpacity={0.38} />
                    <stop offset="95%" stopColor={primaryColor} stopOpacity={0.03} />
                  </linearGradient>
                )}
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={CHART_GRID_STROKE}
                vertical={false}
              />
              <XAxis
                dataKey={xKey}
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={{ stroke: CHART_GRID_STROKE }}
                tickLine={false}
              />
              <YAxis
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                domain={["auto", "auto"]}
                tickFormatter={formatAxisTick}
              />
              <Tooltip
                contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                formatter={(value: unknown, name: unknown) => [
                  formatTooltipValue(value),
                  name && name !== "value" ? String(name) : "",
                ]}
              />
              {isMultiSeries ? (
                seriesKeys.map((key, idx) => {
                  const color = seriesColors[idx % seriesColors.length];
                  return (
                    <Area
                      key={key}
                      type="monotone"
                      dataKey={key}
                      name={key}
                      stackId={config.stacked ? "stack" : undefined}
                      stroke={color}
                      strokeWidth={2}
                      fill={`url(#${gradientPrefix}-${idx})`}
                      dot={{ r: compact ? 2.5 : 3, fill: color }}
                      activeDot={{ r: 5 }}
                    />
                  );
                })
              ) : (
                <Area
                  type="monotone"
                  dataKey={seriesKeys[0] || "value"}
                  stroke={primaryColor}
                  strokeWidth={2.25}
                  fill={`url(#${gradientPrefix}-single)`}
                  dot={{ r: compact ? 3 : 3.5, fill: primaryColor }}
                  activeDot={{ r: 5 }}
                />
              )}
              {isMultiSeries && (
                <Legend
                  wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
                  iconType="circle"
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }

    return (
      <EmptyHint
        message={`Tipe widget "${type}" tidak dikenali`}
        compact={compact}
      />
    );
  };

  if (compact) {
    return <div className="h-full w-full min-h-0 overflow-hidden">{renderBody()}</div>;
  }

  const showMultiSeriesBadge =
    (normalizedType === "BAR" ||
      normalizedType === "LINE" ||
      normalizedType === "AREA") &&
    isMultiSeries &&
    !loading &&
    !error;

  const canExportCsv =
    (showExportCsv ?? true) &&
    !loading &&
    !error &&
    rows.length > 0 &&
    normalizedType !== "TEXT" &&
    normalizedType !== "KPI";

  return (
    <div className="bg-white rounded-xl border border-(--border-subtle) shadow-xs h-full flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-(--border-subtle) bg-(--bg-root) shrink-0">
        <h3 className="text-sm font-semibold text-(--text-primary) m-0 truncate">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          {showMultiSeriesBadge && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-(--emerald-tint) text-(--emerald-700)">
              {seriesKeys.length} Series
            </span>
          )}
          {onDrillDown && activeFilterValue && (config.groupBy || config.xField) && (
            <button
              type="button"
              onClick={() =>
                onDrillDown(String(config.groupBy || config.xField), String(activeFilterValue))
              }
              title="Lihat baris data mentah (Drill-Down)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--emerald-border) bg-(--emerald-tint) text-xs font-medium text-(--emerald-700) hover:bg-[#d5ebe3] cursor-pointer transition-colors"
            >
              <span>Detail</span>
            </button>
          )}
          {canExportCsv && (
            <button
              type="button"
              onClick={() => downloadRowsAsCsv(rows, title)}
              title="Unduh CSV"
              aria-label={`Download CSV ${title}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--border-subtle) bg-white hover:bg-(--bg-sidebar) text-xs text-(--text-secondary) hover:text-(--text-primary) cursor-pointer transition-colors"
            >
              <Download size={12} />
              <span className="hidden sm:inline">CSV</span>
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{renderBody()}</div>
    </div>
  );
}

export const WidgetRenderer = memo(WidgetRendererInner);

export default WidgetRenderer;
