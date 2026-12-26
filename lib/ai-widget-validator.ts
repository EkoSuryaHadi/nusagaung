import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import { detectTableDomain } from "@/lib/data-quality";
import {
  chooseDefaultAggregation,
  isAveragePreferredMetric,
  type GeneratedWidgetSpec,
} from "@/lib/ai-dashboard-generator";
import {
  isCountToken,
  isDateColumn,
  isIdentifierOrCodeName,
  isNumericColumn,
  isSystemMetaColumn,
  rankCategoryColumns,
  resolveColumn,
  type ColumnProfileHint,
  type SchemaCol,
} from "@/lib/ai-column-match";
import { normalizeLayout } from "@/lib/dashboard-layout";
import { parseBucketEdges } from "@/lib/widget-shapes";
import { DISTINCT_AGG, isAnalyticType, supportsDistinctCount } from "@/lib/widget-types";

export const MAX_AI_WIDGETS = 8;
export const MIN_VALID_AI_WIDGETS = 3;

const ALLOWED_TYPES = new Set<GeneratedWidgetSpec["type"]>([
  "KPI",
  "LINE",
  "BAR",
  "PIE",
  "AREA",
  "TABLE",
  "TEXT",
  "COMBO",
  "GAUGE",
  "HISTOGRAM",
  "BOXPLOT",
  "TREEMAP",
  "PIVOT",
  "SCATTER",
]);

const TYPE_ALIASES: Record<string, GeneratedWidgetSpec["type"]> = {
  COLUMN: "BAR",
  COLUMN_CHART: "BAR",
  BOX_PLOT: "BOXPLOT",
  TREE_MAP: "TREEMAP",
  HEATMAP: "PIVOT",
  SCATTER_PLOT: "SCATTER",
  STACKED_BAR: "BAR",
  HORIZONTAL_BAR: "BAR",
  DONUT: "PIE",
  DOUGHNUT: "PIE",
  SCORECARD: "KPI",
  METRIC: "KPI",
  NUMBER: "KPI",
  STAT: "KPI",
  CARD: "KPI",
  TIMESERIES: "LINE",
  TIME_SERIES: "LINE",
  SPARKLINE: "LINE",
  LINE_CHART: "LINE",
  BAR_CHART: "BAR",
  PIE_CHART: "PIE",
  AREA_CHART: "AREA",
  DUAL_AXIS: "COMBO",
  MARKDOWN: "TEXT",
  TEXT_BLOCK: "TEXT",
  DATATABLE: "TABLE",
  DATA_TABLE: "TABLE",
  GRID: "TABLE",
  SPEEDOMETER: "GAUGE",
  RADIAL: "GAUGE",
};

const AGG_ALIASES: Record<string, string> = {
  AVERAGE: "AVG",
  MEAN: "AVG",
  TOTAL: "SUM",
  MAXIMUM: "MAX",
  MINIMUM: "MIN",
};
const VALID_AGGS = new Set(["SUM", "AVG", "COUNT", "MIN", "MAX"]);
const VALID_GRANULARITY = new Set(["auto", "raw", "minute", "hour", "day", "week", "month", "quarter", "year"]);
const VALID_FORMATS = new Set(["standard", "compact", "currency_idr", "percent"]);
const VALID_OPERATORS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in"]);
const VALID_PRESETS = new Set(["7d", "30d", "90d", "mtd", "qtd", "ytd", "custom"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ValidationResult {
  widgets: GeneratedWidgetSpec[];
  warnings: string[];
  dropped: string[];
  repaired: number;
  /** for each accepted widget, its index in the input, so callers can match metadata */
  sources: number[];
}

interface Ctx {
  dataSource: string;
  columns: SchemaCol[];
  columnStats?: Record<string, ColumnProfileHint>;
  numericCols: SchemaCol[];
  dateCols: SchemaCol[];
  categoryCols: SchemaCol[];
  domain: "IOT_TELEMETRY" | "TRANSACTION" | "GENERAL";
  timeSpanHours?: number;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function isDistinctRequest(aggregation: unknown): boolean {
  return /distinct/i.test(String(aggregation ?? ""));
}

function pickGranularity(ctx: Ctx): string {
  const h = ctx.timeSpanHours;
  if (typeof h === "number" && Number.isFinite(h) && h > 0) {
    if (h <= 6) return "minute";
    if (h <= 168) return "hour";
    if (h <= 24 * 120) return "day";
    return "month";
  }
  return ctx.domain === "IOT_TELEMETRY" ? "hour" : "day";
}

function isBadDimensionColumn(col: SchemaCol, ctx: Ctx): boolean {
  if (isSystemMetaColumn(col.name)) return true;
  const hint = ctx.columnStats?.[col.name];
  if (hint?.isUniqueId || hint?.inferredKind === "id") return true;
  return isIdentifierOrCodeName(col.name);
}

function sanitizeWidget(
  raw: unknown,
  index: number,
  ctx: Ctx
): { widget: GeneratedWidgetSpec | null; notes: string[]; dropReason?: string } {
  const notes: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { widget: null, notes, dropReason: `Widget #${index + 1}: bukan objek` };
  }
  const r = raw as Record<string, any>;
  const rawConfig: Record<string, any> =
    r.config && typeof r.config === "object" && !Array.isArray(r.config) ? r.config : {};

  // ── Type ──
  const typeKey = String(r.type ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  let type = (ALLOWED_TYPES.has(typeKey as any)
    ? typeKey
    : TYPE_ALIASES[typeKey]) as GeneratedWidgetSpec["type"] | undefined;
  if (!type) {
    return {
      widget: null,
      notes,
      dropReason: `Widget #${index + 1}: tipe "${String(r.type)}" tidak dikenal`,
    };
  }
  if (!ALLOWED_TYPES.has(typeKey as any)) notes.push(`tipe "${String(r.type)}" dipetakan ke ${type}`);

  const title = (asString(r.title) ?? `${type} ${index + 1}`).slice(0, 80);
  const config: Record<string, unknown> = { dataSource: ctx.dataSource };

  // ── Color / format (shared) ──
  const color = asString(rawConfig.color);
  config.color =
    color && /^#[0-9a-fA-F]{6}$/.test(color)
      ? color
      : GAUNG_CHART_COLORS[index % GAUNG_CHART_COLORS.length];
  const fmt = asString(rawConfig.numberFormat);
  if (fmt && VALID_FORMATS.has(fmt)) config.numberFormat = fmt;
  else if (fmt) notes.push(`numberFormat "${fmt}" tidak valid dibuang`);
  if (typeof rawConfig.decimals === "number" && rawConfig.decimals >= 0 && rawConfig.decimals <= 6) {
    config.decimals = Math.floor(rawConfig.decimals);
  }
  if (asString(rawConfig.prefix)) config.prefix = String(rawConfig.prefix).slice(0, 8);
  if (asString(rawConfig.suffix)) config.suffix = String(rawConfig.suffix).slice(0, 8);

  const geometry = {
    gridX: r.gridX,
    gridY: r.gridY,
    gridW: r.gridW,
    gridH: r.gridH,
  };

  // ── TEXT ──
  if (type === "TEXT") {
    const content = typeof rawConfig.content === "string" ? rawConfig.content.slice(0, 4000) : "";
    config.content = content || `## ${title}`;
    delete config.dataSource;
    return {
      widget: { type, title, ...(geometry as any), config },
      notes,
    };
  }

  // ── TABLE ──
  if (type === "TABLE") {
    if (typeof rawConfig.limit === "number") {
      config.limit = Math.min(500, Math.max(1, Math.floor(rawConfig.limit)));
    }
    return { widget: { type, title, ...(geometry as any), config }, notes };
  }

  // ── Optional filters (all data widgets) ──
  const filterCol = resolveColumn(rawConfig.filterField, ctx.columns);
  if (filterCol && rawConfig.filterValue !== undefined && rawConfig.filterValue !== "") {
    config.filterField = filterCol.name;
    config.filterValue = String(rawConfig.filterValue);
    const op = asString(rawConfig.filterOperator);
    if (op && VALID_OPERATORS.has(op)) config.filterOperator = op;
  } else if (rawConfig.filterField) {
    notes.push(`filter pada kolom "${String(rawConfig.filterField)}" dibuang (kolom tidak ada)`);
  }
  if (Array.isArray(rawConfig.globalFilters)) {
    const cleaned = rawConfig.globalFilters
      .map((gf: any) => {
        const col = resolveColumn(gf?.field, ctx.columns);
        if (!col || gf?.value === undefined || gf?.value === "") return null;
        const op = asString(gf?.operator);
        return {
          field: col.name,
          value: String(gf.value),
          operator: op && VALID_OPERATORS.has(op) ? op : "eq",
        };
      })
      .filter(Boolean);
    if (cleaned.length > 0) config.globalFilters = cleaned;
  }
  if (rawConfig.dateRange && typeof rawConfig.dateRange === "object") {
    const dr = rawConfig.dateRange as Record<string, any>;
    const dcol = resolveColumn(dr.field, ctx.dateCols);
    const preset = asString(dr.preset);
    if (dcol && preset && VALID_PRESETS.has(preset)) {
      if (preset !== "custom") {
        config.dateRange = { field: dcol.name, preset };
      } else if (ISO_DATE_RE.test(String(dr.from)) && ISO_DATE_RE.test(String(dr.to))) {
        config.dateRange = { field: dcol.name, preset, from: dr.from, to: dr.to };
      }
    }
  }

  // ── Sort / limit ──
  const sortDir = String(rawConfig.sortDir ?? "").toUpperCase();
  if (sortDir === "ASC" || sortDir === "DESC") config.sortDir = sortDir;
  const rawSort = asString(rawConfig.sortField);
  if (rawSort) {
    if (rawSort === "value" || rawSort === "name") config.sortField = rawSort;
    else {
      const sc = resolveColumn(rawSort, ctx.columns);
      if (sc) config.sortField = sc.name;
    }
  }
  if (typeof rawConfig.limit === "number" && Number.isFinite(rawConfig.limit)) {
    config.limit = Math.min(500, Math.max(1, Math.floor(rawConfig.limit)));
  }

  const normalizeAgg = (value: unknown): string | undefined => {
    const up = String(value ?? "").trim().toUpperCase();
    if (!up) return undefined;
    const mapped = AGG_ALIASES[up] ?? up;
    return VALID_AGGS.has(mapped) ? mapped : undefined;
  };

  const isMetric = (col: SchemaCol) => isNumericColumn(col, ctx.columnStats?.[col.name]);
  const isDate = (col: SchemaCol) => isDateColumn(col, ctx.columnStats?.[col.name]);

  // ── KPI / GAUGE ──
  if (type === "KPI" || type === "GAUGE") {
    const rawField = rawConfig.kpiField ?? rawConfig.yField;
    let agg = normalizeAgg(rawConfig.aggregation);
    let field = "COUNT(*)";

    const wantsDistinct =
      isDistinctRequest(rawConfig.aggregation) ||
      ((agg === "COUNT" || isCountToken(rawField)) && /\b(unik|unique|distinct)\b/i.test(title));
    if (wantsDistinct) {
      const col = resolveColumn(rawConfig.kpiField ?? rawConfig.yField ?? rawConfig.xField, ctx.columns);
      // Without a column, a row count under that title would be a wrong number.
      if (!col) return { widget: null, notes, dropReason: `"${title}": kolom untuk hitung unik tidak ada` };
      agg = DISTINCT_AGG;
      field = col.name;
    } else if (isCountToken(rawField) || agg === "COUNT") {
      agg = "COUNT";
    } else {
      const col = resolveColumn(rawField, ctx.columns);
      if (col && isMetric(col)) {
        field = col.name;
      } else if (ctx.numericCols[0]) {
        field = ctx.numericCols[0].name;
        notes.push(`kolom KPI "${String(rawField)}" bukan metrik valid, diganti ${field}`);
      } else {
        agg = "COUNT";
        if (rawField) notes.push(`kolom "${String(rawField)}" bukan metrik numerik, KPI memakai COUNT(*)`);
      }
    }

    if (agg === "COUNT") {
      field = "COUNT(*)";
    } else if (agg !== DISTINCT_AGG) {
      agg = agg ?? chooseDefaultAggregation(field, ctx.domain);
      if (agg === "SUM" && isAveragePreferredMetric(field)) {
        agg = "AVG";
        notes.push(`SUM pada metrik intensif/durasi ${field} diganti AVG`);
      }
    }
    config.kpiField = field;
    config.aggregation = agg;
    const compareCol = type === "KPI" ? resolveColumn(rawConfig.compareDateField, ctx.dateCols) : null;
    if (compareCol) {
      config.compareDateField = compareCol.name;
      const period = String(rawConfig.comparePeriod ?? "");
      config.comparePeriod = ["day", "week", "month", "quarter", "year"].includes(period) ? period : "month";
      if (rawConfig.lowerIsBetter === true) config.lowerIsBetter = true;
    }
    if (typeof rawConfig.targetValue === "number" && Number.isFinite(rawConfig.targetValue)) {
      config.targetValue = rawConfig.targetValue;
    }
    // A gauge only means something against a target.
    if (type === "GAUGE" && config.targetValue === undefined && (agg === "COUNT" || agg === DISTINCT_AGG)) {
      type = "KPI";
      notes.push("gauge tanpa target diubah menjadi KPI");
    }
    return { widget: { type, title, ...(geometry as any), config }, notes };
  }

  // ── Analytic widgets: nothing is guessed, incomplete specs are dropped ──
  if (isAnalyticType(type)) {
    if (isDistinctRequest(rawConfig.aggregation)) {
      return { widget: null, notes, dropReason: `"${title}": ${type} tidak mendukung hitung unik` };
    }
    const metric = (value: unknown) => {
      const col = resolveColumn(value, ctx.columns);
      return col && isMetric(col) ? col.name : undefined;
    };
    const dimension = (value: unknown) => {
      const col = resolveColumn(value, ctx.columns);
      return col && !isMetric(col) && !isDate(col) && !isBadDimensionColumn(col, ctx) ? col.name : undefined;
    };
    const incomplete = { widget: null, notes, dropReason: `"${title}": kolom untuk ${type} tidak lengkap` };

    if (type === "HISTOGRAM") {
      const x = metric(rawConfig.xField);
      if (!x) return incomplete;
      config.xField = x;
      if (asString(rawConfig.bucketEdges)) config.bucketEdges = parseBucketEdges(rawConfig.bucketEdges).join(",");
    } else if (type === "BOXPLOT") {
      const x = dimension(rawConfig.xField);
      const y = metric(rawConfig.yField);
      if (!x || !y) return incomplete;
      config.xField = x;
      config.yField = y;
    } else if (type === "SCATTER") {
      const x = metric(rawConfig.xField);
      const y = metric(rawConfig.yField);
      if (!x || !y || x === y) return incomplete;
      config.xField = x;
      config.yField = y;
    } else {
      // TREEMAP and PIVOT
      const x = dimension(rawConfig.xField);
      const column = dimension(rawConfig.columnField);
      if (!x || (type === "PIVOT" && (!column || column === x))) return incomplete;
      config.xField = x;
      if (column && column !== x) config.columnField = column;
      let agg = normalizeAgg(rawConfig.aggregation) ?? "COUNT";
      const y = metric(rawConfig.yField);
      // Treemap areas must add up; summing a duration or sensor reading is meaningless.
      if (!y || (type === "TREEMAP" && agg !== "SUM") || (agg === "SUM" && isAveragePreferredMetric(y))) {
        agg = type === "PIVOT" && y && agg !== "COUNT" ? "AVG" : "COUNT";
      }
      config.aggregation = agg;
      if (agg !== "COUNT") config.yField = y;
    }
    return { widget: { type, title, ...(geometry as any), config }, notes };
  }

  // ── Chart widgets: LINE | AREA | BAR | PIE | COMBO ──
  const wantsTime = type === "LINE" || type === "AREA" || type === "COMBO";

  let xCol = resolveColumn(rawConfig.xField ?? rawConfig.groupBy, ctx.columns);
  if (!xCol) {
    xCol = wantsTime
      ? ctx.dateCols[0] ?? ctx.categoryCols[0] ?? null
      : ctx.categoryCols[0] ?? ctx.dateCols[0] ?? null;
    if (xCol) notes.push(`xField "${String(rawConfig.xField ?? "")}" tidak valid, diganti ${xCol.name}`);
  }
  if (!xCol) {
    return {
      widget: null,
      notes,
      dropReason: `"${title}": tidak ada kolom untuk sumbu X`,
    };
  }

  // Prevent Bar/Pie charts from plotting unique IDs (RecordNo, LicensePlate, No Chasis) or pure metrics on X
  if (
    (type === "BAR" || type === "PIE") &&
    ctx.categoryCols[0] &&
    (isMetric(xCol) || isBadDimensionColumn(xCol, ctx))
  ) {
    notes.push(`xField "${xCol.name}" (ID/metrik) diganti dimensi ${ctx.categoryCols[0].name}`);
    xCol = ctx.categoryCols[0];
  } else if (wantsTime && ctx.dateCols[0] && isBadDimensionColumn(xCol, ctx)) {
    notes.push(`xField "${xCol.name}" diganti kolom waktu ${ctx.dateCols[0].name}`);
    xCol = ctx.dateCols[0];
  }

  // A line implies order over time, so categories such as brands are shown as bars.
  if (
    (type === "LINE" || type === "AREA") &&
    !isDate(xCol) &&
    !isMetric(xCol) &&
    !/year|month|week|quarter|date|time|tahun|bulan|minggu|tanggal|periode/i.test(xCol.name)
  ) {
    notes.push(`${type} pada kategori ${xCol.name} diubah menjadi BAR`);
    type = "BAR";
  }

  const distinct = isDistinctRequest(rawConfig.aggregation);
  let distinctColumn: string | undefined;
  if (distinct) {
    distinctColumn = resolveColumn(rawConfig.yField ?? rawConfig.yFields?.[0], ctx.columns)?.name;
    if (!distinctColumn) {
      return { widget: null, notes, dropReason: `"${title}": kolom untuk hitung unik tidak ada` };
    }
    if (type === "COMBO") type = isDate(xCol) ? "LINE" : "BAR";
  }

  const candidates: unknown[] = distinct ? [] : [
    ...(Array.isArray(rawConfig.yFields) ? rawConfig.yFields : []),
    rawConfig.yField,
  ];
  const ys: string[] = [];
  let sawNonNumeric = false;
  for (const cand of candidates) {
    if (cand === undefined || cand === null || cand === "" || isCountToken(cand)) continue;
    const col = resolveColumn(cand, ctx.columns);
    if (col && isMetric(col)) {
      if (!ys.includes(col.name)) ys.push(col.name);
    } else {
      sawNonNumeric = true;
      notes.push(`kolom nilai "${String(cand)}" bukan metrik numerik valid, dibuang`);
    }
  }

  const agg = normalizeAgg(rawConfig.aggregation);
  let countMode = false;
  if (ys.length === 0 || agg === "COUNT") {
    countMode = true;
    if (sawNonNumeric && agg !== "COUNT") notes.push("tidak ada metrik numerik valid, memakai COUNT(*)");
  }

  if (type === "COMBO" && ys.length < 2) {
    type = isDate(xCol) ? "LINE" : "BAR";
    notes.push(`COMBO butuh 2 metrik, diubah menjadi ${type}`);
  }
  if (type === "PIE" && ys.length > 1) ys.length = 1;

  if (distinct && supportsDistinctCount(type)) {
    config.yField = distinctColumn;
    config.yFields = [distinctColumn];
    config.aggregation = DISTINCT_AGG;
  } else if (countMode) {
    config.yField = "COUNT(*)";
    config.yFields = [];
    config.aggregation = "COUNT";
  } else {
    config.yField = ys[0];
    config.yFields = ys;
    let finalAgg = agg ?? chooseDefaultAggregation(ys[0], ctx.domain);
    if (finalAgg === "COUNT") finalAgg = chooseDefaultAggregation(ys[0], ctx.domain);
    if (finalAgg === "SUM" && ys.some((y) => isAveragePreferredMetric(y))) {
      finalAgg = "AVG";
      notes.push(`SUM pada metrik intensif/durasi ${ys[0]} diganti AVG`);
    }
    config.aggregation = finalAgg;
  }
  config.xField = xCol.name;

  if (isDate(xCol)) {
    const g = asString(rawConfig.dateGranularity);
    if (g && VALID_GRANULARITY.has(g)) config.dateGranularity = g;
    else {
      config.dateGranularity = pickGranularity(ctx);
      if (g) notes.push(`granularitas "${g}" tidak valid, diganti ${config.dateGranularity}`);
    }
  }

  if (type === "BAR") {
    const orientation = asString(rawConfig.orientation);
    if (orientation === "horizontal" || orientation === "vertical") config.orientation = orientation;
    if (typeof rawConfig.stacked === "boolean") config.stacked = rawConfig.stacked;
  }
  if (type === "PIE" && typeof rawConfig.donut === "boolean") config.donut = rawConfig.donut;
  if (type === "AREA" && typeof rawConfig.stacked === "boolean") config.stacked = rawConfig.stacked;

  return { widget: { type, title, ...(geometry as any), config }, notes };
}

/**
 * Validate and auto-repair widgets produced by an LLM.
 */
export function validateAndRepairWidgets(
  rawWidgets: unknown,
  columns: SchemaCol[],
  dataSource: string,
  opts: {
    timeSpanHours?: number;
    maxWidgets?: number;
    columnStats?: Record<string, ColumnProfileHint>;
  } = {}
): ValidationResult {
  const warnings: string[] = [];
  const dropped: string[] = [];
  let repaired = 0;

  if (!Array.isArray(rawWidgets)) {
    return { widgets: [], warnings, dropped: ["Output AI bukan array widget"], repaired, sources: [] };
  }

  const domain = detectTableDomain(columns).domain;
  const statsMap = opts.columnStats;
  const ctx: Ctx = {
    dataSource,
    columns,
    columnStats: statsMap,
    numericCols: columns.filter((c) => isNumericColumn(c, statsMap?.[c.name])),
    dateCols: columns.filter((c) => isDateColumn(c, statsMap?.[c.name])),
    categoryCols: rankCategoryColumns(columns, statsMap),
    domain,
    timeSpanHours: opts.timeSpanHours,
  };

  const max = opts.maxWidgets ?? MAX_AI_WIDGETS;
  const accepted: GeneratedWidgetSpec[] = [];
  const sources: number[] = [];

  rawWidgets.slice(0, max + 8).forEach((raw, i) => {
    if (accepted.length >= max) {
      dropped.push(`Widget #${i + 1}: melebihi batas ${max} widget`);
      return;
    }
    const { widget, notes, dropReason } = sanitizeWidget(raw, i, ctx);
    if (!widget) {
      dropped.push(dropReason ?? `Widget #${i + 1} dibuang`);
      return;
    }
    if (notes.length > 0) {
      repaired++;
      warnings.push(`"${widget.title}": ${notes.join("; ")}`);
    }
    accepted.push(widget);
    sources.push(i);
  });

  return {
    widgets: normalizeLayout(accepted),
    warnings,
    dropped,
    repaired,
    sources,
  };
}
