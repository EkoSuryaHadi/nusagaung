import { GAUNG_CHART_COLORS } from "@/components/charts";
import type { WidgetType } from "@/components/dashboard/WidgetRenderer";

/* ──────────────────────────────────────────────
   Types & Constants
   ────────────────────────────────────────────── */

export interface WidgetConfig {
  dataSource: string;
  xField: string;
  yField: string;
  yFields?: string[];     // Multi-series Y metric columns
  content?: string;     // Text widget markdown / plain content
  color: string;
  // KPI specific
  aggregation: string;   // SUM | AVG | COUNT | MIN | MAX
  kpiField: string;      // column to aggregate for KPI
  groupBy: string;       // optional group by
  // Filter
  filterField: string;
  filterValue: string;
  // Sort
  sortField: string;
  sortDir: string;       // ASC | DESC
  // Number Formatting (Paket 4)
  numberFormat?: string; // standard | compact | currency_idr | percent
  decimals?: number;
  prefix?: string;
  suffix?: string;
  // Enterprise BI & Advanced Variants (Paket 5 & 6)
  dateGranularity?: string;
  targetValue?: number;
  orientation?: "vertical" | "horizontal";
  stacked?: boolean;
  donut?: boolean;
  // Analytic widgets
  compareDateField?: string;
  comparePeriod?: "day" | "week" | "month" | "quarter" | "year";
  lowerIsBetter?: boolean;
  bucketEdges?: string;
  columnField?: string;
  negativeFields?: string[];
}

export interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  config: WidgetConfig;
}

export interface TableOption {
  layer: string;
  tableName: string;
  displayName: string;
  rowsCount?: number;
}

export interface ColumnInfo {
  name: string;
  type: string; // numeric | text | date | categorical
  pgType: string; // original PostgreSQL type
  sampleCount: number;
}

export interface TemplateOption {
  id: string;
  icon: string;
  label: string;
  desc: string;
  layout: "overview" | "deep" | "table" | "custom";
}

export const WIDGET_TYPE_LABELS: Record<WidgetType, string> = {
  LINE: "Grafik Garis",
  BAR: "Grafik Batang",
  PIE: "Pie / Donut",
  AREA: "Grafik Area",
  COMBO: "Kombinasi (Batang+Garis)",
  KPI: "Kartu KPI",
  GAUGE: "Target Gauge",
  TABLE: "Tabel",
  TEXT: "Teks (Markdown)",
  HISTOGRAM: "Histogram Kelompok",
  PIVOT: "Pivot / Heatmap",
  SCATTER: "Scatter Plot",
  WATERFALL: "Waterfall",
  TREEMAP: "Treemap",
  BOXPLOT: "Boxplot Sebaran",
};

export const PALETTE_ITEMS: { type: WidgetType; icon: string; label: string }[] = [
  { type: "LINE", icon: "LineChart", label: "Grafik Garis" },
  { type: "BAR", icon: "BarChart3", label: "Grafik Batang" },
  { type: "PIE", icon: "PieChart", label: "Pie / Donut" },
  { type: "AREA", icon: "AreaChart", label: "Grafik Area" },
  { type: "COMBO", icon: "Layers", label: "Grafik Kombinasi" },
  { type: "KPI", icon: "Gauge", label: "Kartu KPI" },
  { type: "GAUGE", icon: "Gauge", label: "Target Gauge" },
  { type: "TABLE", icon: "Table2", label: "Tabel" },
  { type: "HISTOGRAM", icon: "BarChartHorizontal", label: "Histogram Kelompok" },
  { type: "PIVOT", icon: "Grid3X3", label: "Pivot / Heatmap" },
  { type: "SCATTER", icon: "ScatterChart", label: "Scatter Plot" },
  { type: "WATERFALL", icon: "Waterfall", label: "Waterfall" },
  { type: "TREEMAP", icon: "Treemap", label: "Treemap" },
  { type: "BOXPLOT", icon: "Boxplot", label: "Boxplot Sebaran" },
  { type: "TEXT", icon: "Type", label: "Teks Markdown" },
];

export const DEFAULT_CONFIG: WidgetConfig = {
  dataSource: "",
  xField: "",
  yField: "",
  yFields: [],
  content: "",
  color: GAUNG_CHART_COLORS[0],
  aggregation: "SUM",
  kpiField: "",
  groupBy: "",
  filterField: "",
  filterValue: "",
  sortField: "",
  sortDir: "ASC",
  numberFormat: "standard",
  prefix: "",
  suffix: "",
};

/* ──────────────────────────────────────────────
   Helpers
   ────────────────────────────────────────────── */

export function generateWidgetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `widget-${crypto.randomUUID()}`;
  }
  return `widget-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

export function newWidget(type: WidgetType, count: number): Widget {
  const sizes: Record<WidgetType, { w: number; h: number }> = {
    KPI: { w: 3, h: 2 },
    GAUGE: { w: 3, h: 3 },
    BAR: { w: 4, h: 3 },
    LINE: { w: 6, h: 4 },
    COMBO: { w: 6, h: 4 },
    PIE: { w: 4, h: 3 },
    AREA: { w: 6, h: 4 },
    TABLE: { w: 6, h: 4 },
    TEXT: { w: 4, h: 2 },
    HISTOGRAM: { w: 4, h: 3 },
    PIVOT: { w: 6, h: 4 },
    SCATTER: { w: 6, h: 4 },
    WATERFALL: { w: 6, h: 4 },
    TREEMAP: { w: 6, h: 4 },
    BOXPLOT: { w: 6, h: 4 },
  };
  const sz = sizes[type] || { w: 4, h: 3 };
  return {
    id: generateWidgetId(),
    type,
    title: `${WIDGET_TYPE_LABELS[type]} ${count}`,
    gridX: (count * 4) % 12,
    gridY: Infinity, // push to bottom
    gridW: sz.w,
    gridH: sz.h,
    config: { ...DEFAULT_CONFIG },
  };
}

/* ──────────────────────────────────────────────
   Live Preview Helpers
   ────────────────────────────────────────────── */

export interface WidgetPreviewState {
  rows?: Record<string, unknown>[];
  loading?: boolean;
  error?: string | null;
}

export function buildPreviewSignature(w: Widget): string | null {
  if (w.type === "TEXT") return null;
  if (!w.config.dataSource || !w.config.dataSource.trim()) return null;
  if (
    (w.type === "BAR" || w.type === "LINE" || w.type === "AREA" || w.type === "PIE" || w.type === "COMBO") &&
    !w.config.xField &&
    !w.config.groupBy
  ) {
    return null;
  }
  const c = w.config;
  if ((w.type === "HISTOGRAM" || w.type === "TREEMAP") && !c.xField) return null;
  if (w.type === "PIVOT" && (!c.xField || !c.columnField || c.xField === c.columnField)) return null;
  if ((w.type === "SCATTER" || w.type === "BOXPLOT") && (!c.xField || !c.yField)) return null;
  if (w.type === "WATERFALL" && !c.xField && (c.yFields?.length ?? 0) < 2) return null;
  return JSON.stringify({
    type: w.type,
    dataSource: w.config.dataSource,
    xField: w.config.xField || "",
    yField: w.config.yField || "",
    yFields: Array.isArray(w.config.yFields) ? w.config.yFields : [],
    kpiField: w.config.kpiField || "",
    aggregation: w.config.aggregation || "",
    groupBy: w.config.groupBy || "",
    filterField: w.config.filterField || "",
    filterValue: w.config.filterValue || "",
    dateGranularity: w.config.dateGranularity || "",
    sortField: w.config.sortField || "",
    sortDir: w.config.sortDir || "",
    compareDateField: c.compareDateField || "",
    comparePeriod: c.comparePeriod || "",
    bucketEdges: c.bucketEdges || "",
    columnField: c.columnField || "",
  });
}

/**
 * Resolves a pre-selected Lakehouse table key (`layer/table`) from `/dashboards/new` URL search params.
 * Supports `?dataSource=silver/my_table` and `?layer=silver&table=my_table`.
 * Returns `""` when editing an existing dashboard (`?edit=...`) or when no valid source is supplied.
 */
export function resolveInitialTableKey(search: string): string {
  const params = new URLSearchParams(search);
  if (params.get("edit")) return "";

  const rawDataSource = (params.get("dataSource") || "").trim();
  if (rawDataSource.includes("/")) {
    const [rawLayer, ...rest] = rawDataSource.split("/");
    const layer = rawLayer.trim().toLowerCase();
    const table = rest.join("/").trim();
    if ((layer === "bronze" || layer === "silver" || layer === "gold") && table) {
      return `${layer}/${table}`;
    }
  }

  const rawLayer = (params.get("layer") || "").trim().toLowerCase();
  const rawTable = (params.get("table") || "").trim();
  if ((rawLayer === "bronze" || rawLayer === "silver" || rawLayer === "gold") && rawTable) {
    return `${rawLayer}/${rawTable}`;
  }

  return "";
}
