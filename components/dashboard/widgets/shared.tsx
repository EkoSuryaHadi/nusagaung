"use client";

import { Database } from "lucide-react";
import { formatMetricValue, type NumberFormatMode } from "@/lib/formatters";
import { GAUNG_CHART_COLORS } from "@/components/charts";
import type { WidgetType } from "@/lib/widget-types";

export interface WidgetRenderConfig {
  dataSource?: string;
  layer?: string;
  table?: string;
  xField?: string;
  yField?: string;
  yFields?: string[];
  /** Readable names for the columns in yFields, shown in the legend and tooltip */
  seriesLabels?: Record<string, string>;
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
  compareDateField?: string;
  comparePeriod?: string;
  lowerIsBetter?: boolean;
  bucketEdges?: string;
  columnField?: string;
  negativeFields?: string[];
}

/** Props every widget receives, whatever chart library draws it. */
export interface WidgetProps {
  type: WidgetType;
  rows: Record<string, unknown>[];
  config: WidgetRenderConfig;
  /** primary colour; `colors` is the full series palette starting with it */
  color: string;
  colors: string[];
  compact: boolean;
  formatValue: (value: unknown) => string;
  onDataPointClick?: (field: string, value: string) => void;
  activeFilterValue?: string | null;
  /** the chart shows one page of categories, so it may scroll instead of squeezing its bars */
  paged?: boolean;
}

const VALID_HEX_REGEX = /^#[0-9a-fA-F]{3,8}$/;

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

export function toNumericIfPossible(val: unknown): unknown {
  if (typeof val === "number") return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return val;
}

export function extractKpiRawValue(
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

export function formatTooltipValue(value: unknown): string {
  if (typeof value === "number") return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  if (value === null || value === undefined) return "—";
  return String(value);
}

export function seriesLabel(config: WidgetRenderConfig, key: string): string {
  // A chart with one series gets its values in a column called "value".
  if (key === "value") return config.seriesLabels?.[config.yFields?.[0] ?? config.yField ?? ""] ?? key;
  return config.seriesLabels?.[key] ?? key;
}

/** Normalises query rows into chart data plus the label and series keys. */
export function resolveSeries(rows: Record<string, unknown>[], config: WidgetRenderConfig) {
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
}

export function hasCustomFormat(config: WidgetRenderConfig): boolean {
  return Boolean(
    (config.numberFormat && config.numberFormat !== "standard") ||
      config.decimals !== undefined ||
      config.prefix ||
      config.suffix
  );
}

export function EmptyHint({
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
