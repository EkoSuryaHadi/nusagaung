import { prisma } from "@/lib/prisma";
import {
  validateAggFn,
  validateColumnIdentifier,
  validateIdentifier,
  validateLayer,
} from "@/lib/queryGuard";
import { parseBucketEdges, TREEMAP_MAX_ITEMS, TREEMAP_OTHER_LABEL, BOXPLOT_MAX_GROUPS } from "@/lib/widget-shapes";
import { DISTINCT_AGG, supportsDistinctCount, type WidgetType } from "@/lib/widget-types";

export type DashboardWidgetType = WidgetType;

export type FilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  | "in";

export type DateGranularity = "auto" | "raw" | "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";
export type DateRangePreset = "7d" | "30d" | "90d" | "mtd" | "qtd" | "ytd" | "custom";

export interface DateRangeFilter {
  field: string;
  preset?: DateRangePreset;
  from?: string;
  to?: string;
}

export interface GlobalFilterItem {
  field: string;
  value: string;
  operator?: FilterOperator;
}

export interface WidgetQueryConfig {
  dataSource?: string;
  layer?: string;
  table?: string;
  xField?: string;
  yField?: string;
  yFields?: string[];
  kpiField?: string;
  aggregation?: string;
  groupBy?: string;
  filterField?: string;
  filterValue?: string;
  filterOperator?: FilterOperator;
  globalFilters?: GlobalFilterItem[];
  dateGranularity?: DateGranularity;
  dateRange?: DateRangeFilter;
  sortField?: string;
  sortDir?: string;
  limit?: number;
  targetValue?: number;
  /** KPI: date column used to compare the latest period with the one before */
  compareDateField?: string;
  comparePeriod?: DateGranularity;
  /** HISTOGRAM: comma-separated upper bounds, e.g. "30,60,90" */
  bucketEdges?: string;
  /** PIVOT: column dimension (xField is the row dimension) */
  columnField?: string;
  /** BAR/COMBO by category: the page to read, sent by the viewer and never saved */
  page?: PageRequest;
}

export interface PageRequest {
  number?: number;
  size?: number;
}

export interface SafeSqlPlan {
  sql: string;
  params: unknown[];
  layer: string;
  table: string;
  /** Set for charts that cut their points: how many are kept, which ones, and how to count all */
  cut?: { limit: number; keeps: TruncationInfo["keeps"]; countSql: string };
  /** Set instead of `cut` when one page of categories is read */
  page?: { number: number; size: number; defaultSize: number; countSql: string };
}

/** Which page of categories a chart shows. */
export interface PagingInfo {
  number: number;
  size: number;
  /** the size used when the viewer has not chosen one */
  defaultSize: number;
  total: number;
}

/** Reported when a chart has more points than it can draw. */
export interface TruncationInfo {
  shown: number;
  total: number;
  /** "latest": the end of the timeline; "top": the first ones in the chart's sort order */
  keeps: "latest" | "top";
}

const MAX_CHART_POINTS = 200;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE_NUMBER = 100_000;

function isCountAllToken(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toUpperCase();
  return normalized === "*" || normalized === "COUNT(*)";
}

function clampLimit(value: unknown, defaultLimit: number, maxLimit: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultLimit;
  }
  const floored = Math.floor(value);
  return Math.min(Math.max(floored, 1), maxLimit);
}

/**
 * Unique counts group first and count after: several times faster than COUNT(DISTINCT)
 * on millions of rows. `key` is the chart label or period; omit it for a single number.
 * Blank text counts as no value, and byte-order collation keeps large counts fast.
 */
function distinctCountSql(opts: {
  column: string;
  from: string;
  alias: string;
  key?: { expr: string; alias: string };
}): string {
  const value = `NULLIF(TRIM(CAST("${opts.column}" AS TEXT)), '') COLLATE "C" as v`;
  if (!opts.key) {
    return `SELECT COUNT(v) as "${opts.alias}" FROM (SELECT ${value} ${opts.from} GROUP BY 1) uniq`;
  }
  const { expr, alias } = opts.key;
  return `SELECT ${alias}, COUNT(v) as ${opts.alias} FROM (SELECT ${expr} as ${alias}, ${value} ${opts.from} GROUP BY 1, 2) uniq GROUP BY ${alias}`;
}

/**
 * Strictly validate sort direction to either "ASC" or "DESC".
 */
export function validateSortDir(dir?: string): "ASC" | "DESC" {
  return typeof dir === "string" && dir.toUpperCase().trim() === "DESC" ? "DESC" : "ASC";
}

const VALID_DATE_GRANULARITIES: Record<Exclude<DateGranularity, "raw" | "auto">, string> = {
  minute: "YYYY-MM-DD HH24:MI",
  hour: "YYYY-MM-DD HH24:00",
  day: "YYYY-MM-DD",
  week: 'IYYY-"W"IW',
  month: "YYYY-MM",
  quarter: 'YYYY-"Q"Q',
  year: "YYYY",
};

/**
 * "auto" needs the data's time span, so executeSafeWidgetQuery resolves it first;
 * here, without a database, it means no grouping.
 */
export function validateDateGranularity(raw?: string): Exclude<DateGranularity, "auto"> {
  if (!raw || typeof raw !== "string") return "raw";
  const norm = raw.toLowerCase().trim() as Exclude<DateGranularity, "auto">;
  if ((norm as string) === "auto") return "raw";
  if (norm === "raw" || norm in VALID_DATE_GRANULARITIES) return norm;
  throw new TypeError(`Invalid dateGranularity "${raw}".`);
}

/** Coarsest-needed grouping that keeps a timeline readable (under about 180 points). */
export function pickAutoGranularity(
  spanHours: number,
  dateOnly: boolean
): Exclude<DateGranularity, "auto"> {
  if (!Number.isFinite(spanHours) || spanHours < 0) return "raw";
  if (!dateOnly && spanHours <= 3) return "minute";
  if (!dateOnly && spanHours <= 24 * 4) return "hour";
  const days = spanHours / 24;
  if (days <= 180) return "day";
  if (days <= 366 * 10) return "month";
  if (days <= 366 * 40) return "quarter";
  return "year";
}

export function validateFilterOperator(raw?: string): FilterOperator {
  if (!raw || typeof raw !== "string") return "eq";
  const norm = raw.toLowerCase().trim();
  const allowed: FilterOperator[] = ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in"];
  if (allowed.includes(norm as FilterOperator)) return norm as FilterOperator;
  return "eq";
}

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function resolveDateRangeBounds(
  dr: DateRangeFilter,
  now: Date = new Date()
): { from?: string; to?: string } {
  const preset = dr.preset || "custom";
  if (preset === "custom") {
    const isoRe = /^\d{4}-\d{2}-\d{2}/;
    return {
      from: dr.from && isoRe.test(dr.from) ? dr.from.slice(0, 10) : undefined,
      to: dr.to && isoRe.test(dr.to) ? dr.to.slice(0, 10) : undefined,
    };
  }

  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);

  if (preset === "7d") {
    start.setUTCDate(start.getUTCDate() - 6);
  } else if (preset === "30d") {
    start.setUTCDate(start.getUTCDate() - 29);
  } else if (preset === "90d") {
    start.setUTCDate(start.getUTCDate() - 89);
  } else if (preset === "mtd") {
    start.setUTCDate(1);
  } else if (preset === "qtd") {
    const qStartMonth = Math.floor(start.getUTCMonth() / 3) * 3;
    start.setUTCMonth(qStartMonth, 1);
  } else if (preset === "ytd") {
    start.setUTCMonth(0, 1);
  }

  return { from: toIsoDate(start), to: toIsoDate(end) };
}

function buildWhereClause(cfg: WidgetQueryConfig): { whereClause: string; params: unknown[] } {
  const activeFilters: GlobalFilterItem[] = [];

  if (typeof cfg.filterField === "string" && cfg.filterField.trim() !== "") {
    if (cfg.filterValue !== undefined && cfg.filterValue !== null && String(cfg.filterValue) !== "") {
      activeFilters.push({
        field: cfg.filterField.trim(),
        value: String(cfg.filterValue),
        operator: validateFilterOperator(cfg.filterOperator),
      });
    } else {
      validateColumnIdentifier(cfg.filterField.trim(), "Filter column");
    }
  }

  if (Array.isArray(cfg.globalFilters)) {
    for (const gf of cfg.globalFilters) {
      if (
        gf &&
        typeof gf.field === "string" &&
        gf.field.trim() !== "" &&
        gf.value !== undefined &&
        gf.value !== null &&
        String(gf.value) !== ""
      ) {
        activeFilters.push({
          field: gf.field.trim(),
          value: String(gf.value),
          operator: validateFilterOperator(gf.operator),
        });
      }
    }
  }

  const conditions: string[] = [];
  const params: unknown[] = [];

  for (const f of activeFilters) {
    const safeCol = validateColumnIdentifier(f.field, "Filter column");
    const op = f.operator || "eq";

    if (op === "in") {
      const items = f.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 50);
      if (items.length > 0) {
        const placeholders = items.map((item) => {
          params.push(item);
          return `$${params.length}`;
        });
        conditions.push(`CAST("${safeCol}" AS TEXT) IN (${placeholders.join(", ")})`);
      }
      continue;
    }

    if (op === "contains") {
      params.push(`%${f.value}%`);
      conditions.push(`CAST("${safeCol}" AS TEXT) ILIKE $${params.length}`);
      continue;
    }

    if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
      const sqlOp = op === "gt" ? ">" : op === "gte" ? ">=" : op === "lt" ? "<" : "<=";
      const asNum = Number(f.value);
      if (Number.isFinite(asNum) && f.value.trim() !== "") {
        params.push(asNum);
        conditions.push(`CAST("${safeCol}" AS DOUBLE PRECISION) ${sqlOp} $${params.length}`);
      } else {
        params.push(f.value);
        conditions.push(`CAST("${safeCol}" AS TEXT) ${sqlOp} $${params.length}`);
      }
      continue;
    }

    if (op === "neq") {
      params.push(f.value);
      conditions.push(`CAST("${safeCol}" AS TEXT) != $${params.length}`);
      continue;
    }

    // Default: eq
    params.push(f.value);
    conditions.push(`CAST("${safeCol}" AS TEXT) = $${params.length}`);
  }

  // Optional Date Range filter (index-friendly timestamp bounds)
  if (cfg.dateRange && typeof cfg.dateRange.field === "string" && cfg.dateRange.field.trim() !== "") {
    const safeDateCol = validateColumnIdentifier(cfg.dateRange.field.trim(), "Date range column");
    const bounds = resolveDateRangeBounds(cfg.dateRange);
    if (bounds.from) {
      params.push(`${bounds.from} 00:00:00`);
      // The sub-select makes PostgreSQL convert the bound once, not once per row.
      conditions.push(`CAST("${safeDateCol}" AS TIMESTAMP) >= (SELECT CAST($${params.length} AS TIMESTAMP))`);
    }
    if (bounds.to) {
      params.push(`${bounds.to} 23:59:59`);
      conditions.push(`CAST("${safeDateCol}" AS TIMESTAMP) <= (SELECT CAST($${params.length} AS TIMESTAMP))`);
    }
  }

  if (conditions.length === 0) {
    return { whereClause: "", params: [] };
  }

  return {
    whereClause: ` WHERE ${conditions.join(" AND ")}`,
    params,
  };
}

function resolveGroupedOrderBy(opts: {
  sortField?: string;
  sortDir?: string;
  safeLabel: string;
  defaultOrderBy: string;
  safeYFields?: string[];
  safeVal?: string;
}): string {
  const rawSort = typeof opts.sortField === "string" ? opts.sortField.trim() : "";
  if (!rawSort) {
    return opts.defaultOrderBy;
  }

  const safeSortDir = validateSortDir(opts.sortDir);

  if (rawSort === "name" || rawSort === opts.safeLabel) {
    return `"${opts.safeLabel}" ${safeSortDir}`;
  }

  if (rawSort === "value") {
    if (opts.safeYFields && opts.safeYFields.length > 0) {
      return `"${opts.safeYFields[0]}" ${safeSortDir}`;
    }
    return `value ${safeSortDir}`;
  }

  const safeSort = validateColumnIdentifier(rawSort, "Sort column");
  if (opts.safeYFields && opts.safeYFields.length > 0) {
    if (opts.safeYFields.includes(safeSort)) {
      return `"${safeSort}" ${safeSortDir}`;
    }
    return `"${opts.safeLabel}" ${safeSortDir}`;
  }

  if (opts.safeVal && safeSort === opts.safeVal) {
    return `value ${safeSortDir}`;
  }

  return `"${opts.safeLabel}" ${safeSortDir}`;
}

function extractSchemaColumnNames(schema: unknown): Set<string> {
  const cols = new Set<string>();
  let parsed: unknown = schema;
  if (typeof schema === "string") {
    try {
      parsed = JSON.parse(schema);
    } catch {
      return cols;
    }
  }
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === "object" && typeof (item as { name?: unknown }).name === "string") {
        const name = (item as { name: string }).name.trim();
        if (name) cols.add(name);
      }
    }
  }
  return cols;
}

/**
 * Extract and strictly validate lakehouse layer and table name from widget config.
 * Returns null if no source is configured; throws TypeError if configured values are invalid.
 */
export function parseWidgetSource(
  cfg: WidgetQueryConfig
): { layer: string; table: string } | null {
  let rawLayer = cfg.layer;
  let rawTable = cfg.table;

  if ((!rawLayer || !rawTable) && typeof cfg.dataSource === "string" && cfg.dataSource.trim() !== "") {
    const parts = cfg.dataSource.split("/");
    if (!rawLayer) rawLayer = parts[0];
    if (!rawTable) rawTable = parts.slice(1).join("/");
  }

  if (!rawLayer || !rawTable) {
    return null;
  }

  const layer = validateLayer(rawLayer);
  const table = validateIdentifier(rawTable, "Table name");
  return { layer, table };
}

/**
 * Build a safe, parameterized PostgreSQL SELECT plan for a dashboard widget.
 * Returns null for TEXT widgets or when no data source is configured.
 * Throws TypeError on any invalid layer, identifier, or aggregation function.
 */
export function buildSafeWidgetSql(
  widgetType: string,
  cfg: WidgetQueryConfig
): SafeSqlPlan | null {
  const type = (widgetType || "").toUpperCase();
  if (type === "TEXT") {
    return null;
  }

  const source = parseWidgetSource(cfg);
  if (!source) {
    return null;
  }

  const { layer: safeLayer, table: safeTable } = source;
  const fromClause = `FROM "${safeLayer}"."${safeTable}"`;
  const { whereClause, params } = buildWhereClause(cfg);
  const distinct = supportsDistinctCount(type) && cfg.aggregation?.toUpperCase() === DISTINCT_AGG;

  if (type === "KPI" && cfg.compareDateField?.trim()) {
    const dateCol = validateColumnIdentifier(cfg.compareDateField.trim(), "compareDateField");
    const requested = validateDateGranularity(cfg.comparePeriod);
    const period = requested === "raw" ? "month" : requested;
    const rawCol = cfg.kpiField || cfg.xField;
    const column = !rawCol || isCountAllToken(rawCol) ? null : validateColumnIdentifier(rawCol, "kpiField");
    if (distinct && !column) return null;
    const valueExpr = !column || distinct ? "COUNT(*)" : `${validateAggFn(cfg.aggregation || "SUM")}("${column}")`;
    const periodExpr = `TO_CHAR(DATE_TRUNC('${period}', CAST("${dateCol}" AS TIMESTAMP)), '${VALID_DATE_GRANULARITIES[period]}')`;
    const perPeriod =
      distinct && column
        ? distinctCountSql({ column, from: `${fromClause}${whereClause}`, alias: "value", key: { expr: periodExpr, alias: "period" } })
        : `SELECT ${periodExpr} as period, ${valueExpr} as value ${fromClause}${whereClause} GROUP BY 1`;
    return {
      sql: `SELECT period, value FROM (${perPeriod} ORDER BY 1 DESC NULLS LAST LIMIT 12) recent ORDER BY period ASC`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  // Analytic widgets keep original column names so role-based PII masking still applies.
  if (type === "HISTOGRAM") {
    if (!cfg.xField) return null;
    const col = validateColumnIdentifier(cfg.xField, "xField");
    const value = `CAST("${col}" AS DOUBLE PRECISION)`;
    const whens = parseBucketEdges(cfg.bucketEdges)
      .map((edge, i) => `WHEN ${value} <= ${edge} THEN ${i}`)
      .join(" ");
    const last = parseBucketEdges(cfg.bucketEdges).length;
    return {
      sql: `SELECT bucket, COUNT(*) as value FROM (SELECT CASE WHEN ${value} IS NULL THEN NULL ${whens} ELSE ${last} END as bucket ${fromClause}${whereClause}) binned WHERE bucket IS NOT NULL GROUP BY bucket ORDER BY bucket`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  // Aggregated in the database, so the payload stays small however large the table is.
  if (type === "TREEMAP") {
    if (!cfg.xField) return null;
    const agg = validateAggFn(cfg.aggregation || "COUNT");
    // Tile area must add up, so only COUNT and SUM are meaningful.
    const useSum = agg === "SUM";
    if (useSum && !cfg.yField) return null;
    const valueExpr = useSum ? `SUM("${validateColumnIdentifier(cfg.yField!, "yField")}")` : "COUNT(*)";
    const dims = [validateColumnIdentifier(cfg.xField, "xField")];
    if (cfg.columnField && cfg.columnField !== cfg.xField) {
      dims.push(validateColumnIdentifier(cfg.columnField, "columnField"));
    }
    const names = dims.map((d) => `"${d}"`).join(", ");
    // Everything past the largest tiles is folded into one tile, keeping the total correct.
    const folded = dims
      .map((d, i) => {
        const other = i === 0 ? `'${TREEMAP_OTHER_LABEL}'` : "''";
        return `CASE WHEN rn <= ${TREEMAP_MAX_ITEMS} THEN CAST("${d}" AS TEXT) ELSE ${other} END as "${d}"`;
      })
      .join(", ");
    const groupBy = dims.map((_, i) => i + 1).join(", ");
    return {
      sql: `SELECT ${folded}, SUM(value) as value FROM (SELECT ${names}, value, ROW_NUMBER() OVER (ORDER BY value DESC NULLS LAST) as rn FROM (SELECT ${names}, ${valueExpr} as value ${fromClause}${whereClause} GROUP BY ${names}) grouped) ranked GROUP BY ${groupBy} ORDER BY value DESC NULLS LAST`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  // Quartiles are computed in the database: one row per category, whatever the table size.
  // Whiskers are the furthest actual values within 1.5 x IQR of the box.
  if (type === "BOXPLOT") {
    if (!cfg.xField || !cfg.yField) return null;
    const cat = validateColumnIdentifier(cfg.xField, "xField");
    const val = validateColumnIdentifier(cfg.yField, "yField");
    const lower = "s.q1 - 1.5 * (s.q3 - s.q1)";
    const upper = "s.q3 + 1.5 * (s.q3 - s.q1)";
    const percentile = (p: number) => `PERCENTILE_CONT(${p}) WITHIN GROUP (ORDER BY v)`;
    return {
      sql:
        `WITH d AS (SELECT COALESCE(CAST("${cat}" AS TEXT), '—') as c, CAST("${val}" AS DOUBLE PRECISION) as v ${fromClause}${whereClause}), ` +
        `s AS (SELECT c, COUNT(*) as total, ${percentile(0.25)} as q1, ${percentile(0.5)} as median, ${percentile(0.75)} as q3 ` +
        `FROM d WHERE v IS NOT NULL GROUP BY c ORDER BY total DESC LIMIT ${BOXPLOT_MAX_GROUPS}) ` +
        `SELECT s.c as "${cat}", s.total, s.q1, s.median, s.q3, ` +
        `MIN(d.v) FILTER (WHERE d.v >= ${lower}) as low, MAX(d.v) FILTER (WHERE d.v <= ${upper}) as high, ` +
        `COUNT(*) FILTER (WHERE d.v < ${lower} OR d.v > ${upper}) as outliers ` +
        `FROM s JOIN d ON d.c = s.c AND d.v IS NOT NULL GROUP BY s.c, s.total, s.q1, s.median, s.q3 ORDER BY s.median DESC`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "PIVOT") {
    if (!cfg.xField || !cfg.columnField || cfg.xField === cfg.columnField) return null;
    const rowCol = validateColumnIdentifier(cfg.xField, "xField");
    const colCol = validateColumnIdentifier(cfg.columnField, "columnField");
    const agg = validateAggFn(cfg.aggregation || "COUNT");
    if (agg !== "COUNT" && !cfg.yField) return null;
    const valueExpr =
      agg === "COUNT" || !cfg.yField || isCountAllToken(cfg.yField)
        ? "COUNT(*)"
        : `${agg}("${validateColumnIdentifier(cfg.yField, "yField")}")`;
    return {
      sql: `SELECT "${rowCol}", "${colCol}", ${valueExpr} as value ${fromClause}${whereClause} GROUP BY "${rowCol}", "${colCol}" ORDER BY "${rowCol}", "${colCol}" LIMIT 500`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "SCATTER") {
    if (!cfg.xField || !cfg.yField) return null;
    const xCol = validateColumnIdentifier(cfg.xField, "xField");
    const yCol = validateColumnIdentifier(cfg.yField, "yField");
    const select = xCol === yCol ? `"${xCol}"` : `"${xCol}", "${yCol}"`;
    return {
      // A random sample: the first 1000 rows of a table often share one date or branch.
      sql: `SELECT ${select} ${fromClause}${whereClause} ORDER BY random() LIMIT 1000`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "WATERFALL") {
    const agg = validateAggFn(cfg.aggregation || "SUM");
    const columns = Array.isArray(cfg.yFields) ? cfg.yFields.filter(Boolean) : [];
    // Column mode: each selected metric is one step.
    if (!cfg.xField) {
      if (columns.length < 2) return null;
      const selects = columns
        .map((f) => validateColumnIdentifier(f, "yFields"))
        .map((f) => `${agg}("${f}") as "${f}"`)
        .join(", ");
      return { sql: `SELECT ${selects} ${fromClause}${whereClause}`, params, layer: safeLayer, table: safeTable };
    }
    // Category mode: each category is one step.
    const label = validateColumnIdentifier(cfg.xField, "xField");
    if (agg !== "COUNT" && !cfg.yField) return null;
    const valueExpr =
      agg === "COUNT" || !cfg.yField || isCountAllToken(cfg.yField)
        ? "COUNT(*)"
        : `${agg}("${validateColumnIdentifier(cfg.yField, "yField")}")`;
    return {
      sql: `SELECT "${label}", ${valueExpr} as value ${fromClause}${whereClause} GROUP BY "${label}" ORDER BY value DESC LIMIT 20`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "KPI" || type === "GAUGE") {
    const rawKpiCol = cfg.kpiField || cfg.xField;
    if (distinct) {
      if (!rawKpiCol || isCountAllToken(rawKpiCol)) return null;
      const column = validateColumnIdentifier(rawKpiCol, "kpiField");
      // Aliased "count": the result is a number, so masking by column name must not hide it.
      return {
        sql: distinctCountSql({ column, from: `${fromClause}${whereClause}`, alias: "count" }),
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }
    const safeAgg = cfg.aggregation
      ? validateAggFn(cfg.aggregation)
      : cfg.yField
      ? validateAggFn(cfg.yField)
      : "SUM";

    if (isCountAllToken(rawKpiCol) || (safeAgg === "COUNT" && !rawKpiCol) || !rawKpiCol) {
      return {
        sql: `SELECT COUNT(*) as "count" ${fromClause}${whereClause}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const safeCol = validateColumnIdentifier(rawKpiCol, "kpiField");
    return {
      sql: `SELECT ${safeAgg}("${safeCol}") as "${safeCol}" ${fromClause}${whereClause}`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "TABLE") {
    const safeLimit = clampLimit(cfg.limit, 500, 500);
    let orderBy = "";
    if (typeof cfg.sortField === "string" && cfg.sortField.trim() !== "") {
      const safeSortCol = validateColumnIdentifier(cfg.sortField.trim(), "Sort column");
      orderBy = ` ORDER BY "${safeSortCol}" ${validateSortDir(cfg.sortDir)}`;
    }

    return {
      sql: `SELECT * ${fromClause}${whereClause}${orderBy} LIMIT ${safeLimit}`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  const safeAgg = distinct ? DISTINCT_AGG : cfg.aggregation ? validateAggFn(cfg.aggregation) : "SUM";
  const safeLabel = validateColumnIdentifier(cfg.groupBy || cfg.xField || "name", "xField");
  const rawYFields =
    Array.isArray(cfg.yFields) && cfg.yFields.length > 0
      ? cfg.yFields
      : cfg.yField
      ? [cfg.yField]
      : [];

  // Charts draw a limited number of points. A timeline keeps its end, not its start,
  // so new data never silently falls off the chart.
  const pointsPlan = (grouped: string, labelExpr: string, orderBy: string, bucketed: boolean): SafeSqlPlan => {
    const limit = clampLimit(cfg.limit, MAX_CHART_POINTS, MAX_CHART_POINTS);
    const timeline =
      (bucketed || type === "LINE" || type === "AREA") &&
      ["name ASC", '"name" ASC', `"${safeLabel}" ASC`].includes(orderBy);
    // A limit the author chose (e.g. top 10) is intended, so only the built-in one is reported.
    const ownLimit = typeof cfg.limit === "number" && cfg.limit <= MAX_CHART_POINTS;
    const countSql = `SELECT COUNT(*) as total FROM (SELECT 1 ${fromClause}${whereClause} GROUP BY ${labelExpr}) points`;
    if (cfg.page && !bucketed && (type === "BAR" || type === "COMBO")) {
      // A "top 15" chart keeps 15 per page until the viewer picks another size.
      const defaultSize = clampLimit(cfg.limit, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
      const size = clampLimit(cfg.page.size, defaultSize, MAX_PAGE_SIZE);
      const number = clampLimit(cfg.page.number, 1, MAX_PAGE_NUMBER);
      return {
        // The label breaks ties; without it equal values could repeat or go missing between pages.
        sql: `${grouped} ORDER BY ${orderBy}, name ASC LIMIT ${size} OFFSET ${(number - 1) * size}`,
        params,
        layer: safeLayer,
        table: safeTable,
        page: { number, size, defaultSize, countSql },
      };
    }
    return {
      sql: timeline
        ? `SELECT * FROM (${grouped} ORDER BY ${orderBy.replace(/ASC$/, "DESC NULLS LAST")} LIMIT ${limit}) latest ORDER BY name ASC`
        : `${grouped} ORDER BY ${orderBy} LIMIT ${limit}`,
      params,
      layer: safeLayer,
      table: safeTable,
      ...(ownLimit
        ? {}
        : {
            cut: {
              limit,
              keeps: timeline ? ("latest" as const) : ("top" as const),
              countSql,
            },
          }),
    };
  };

  if (distinct) {
    const column = rawYFields[0];
    if (!column || isCountAllToken(column)) return null;
    const granularity = type === "PIE" ? "raw" : validateDateGranularity(cfg.dateGranularity);
    const bucketed = granularity !== "raw";
    const labelExpr = bucketed
      ? `TO_CHAR(DATE_TRUNC('${granularity}', CAST("${safeLabel}" AS TIMESTAMP)), '${VALID_DATE_GRANULARITIES[granularity]}')`
      : `"${safeLabel}"`;
    const orderBy =
      bucketed && !cfg.sortField
        ? "name ASC"
        : resolveGroupedOrderBy({
            sortField: cfg.sortField,
            sortDir: cfg.sortDir,
            safeLabel: "name",
            defaultOrderBy: type === "LINE" || type === "AREA" ? "name ASC" : "value DESC",
          });
    const counted = distinctCountSql({
      column: validateColumnIdentifier(column, "yField"),
      from: `${fromClause}${whereClause}`,
      alias: "value",
      key: { expr: labelExpr, alias: "name" },
    });
    if (type !== "PIE") return pointsPlan(counted, labelExpr, orderBy, bucketed);
    return {
      sql: `${counted} ORDER BY ${orderBy} LIMIT 50`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "PIE") {
    const rawVal = rawYFields[0];
    if (safeAgg === "COUNT" || !rawVal || isCountAllToken(rawVal)) {
      const orderBy = resolveGroupedOrderBy({
        sortField: cfg.sortField,
        sortDir: cfg.sortDir,
        safeLabel,
        defaultOrderBy: "value DESC",
      });
      return {
        sql: `SELECT "${safeLabel}" as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT 50`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const safeVal = validateColumnIdentifier(rawVal, "yField");
    const orderBy = resolveGroupedOrderBy({
      sortField: cfg.sortField,
      sortDir: cfg.sortDir,
      safeLabel,
      defaultOrderBy: "value DESC",
      safeVal,
    });
    return {
      sql: `SELECT "${safeLabel}" as name, ${safeAgg}("${safeVal}") as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT 50`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "BAR" || type === "LINE" || type === "AREA" || type === "COMBO") {
    const granularity = validateDateGranularity(cfg.dateGranularity);
    const labelExpr =
      granularity !== "raw"
        ? `TO_CHAR(DATE_TRUNC('${granularity}', CAST("${safeLabel}" AS TIMESTAMP)), '${VALID_DATE_GRANULARITIES[granularity]}')`
        : `"${safeLabel}"`;
    const defaultSingleOrderBy =
      granularity !== "raw"
        ? `name ASC`
        : type === "LINE" || type === "AREA"
        ? `"${safeLabel}" ASC`
        : "value DESC";

    if (safeAgg === "COUNT") {
      const orderBy =
        granularity !== "raw" && !cfg.sortField
          ? "name ASC"
          : resolveGroupedOrderBy({
              sortField: cfg.sortField,
              sortDir: cfg.sortDir,
              safeLabel: granularity !== "raw" ? "name" : safeLabel,
              defaultOrderBy: defaultSingleOrderBy,
            });
      return pointsPlan(
        `SELECT ${labelExpr} as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY ${labelExpr}`,
        labelExpr,
        orderBy,
        granularity !== "raw"
      );
    }

    if (rawYFields.length > 1) {
      const safeYFields = rawYFields.map((f) => validateColumnIdentifier(f, "yFields"));
      const metricSelects = safeYFields
        .map((f) => `${safeAgg}("${f}") as "${f}"`)
        .join(", ");
      const multiOrderBy =
        granularity !== "raw" && !cfg.sortField
          ? "name ASC"
          : resolveGroupedOrderBy({
              sortField: cfg.sortField,
              sortDir: cfg.sortDir,
              safeLabel: granularity !== "raw" ? "name" : safeLabel,
              defaultOrderBy: granularity !== "raw" ? "name ASC" : `"${safeLabel}" ASC`,
              safeYFields,
            });
      return pointsPlan(
        `SELECT ${labelExpr} as name, ${metricSelects} ${fromClause}${whereClause} GROUP BY ${labelExpr}`,
        labelExpr,
        multiOrderBy,
        granularity !== "raw"
      );
    }

    const rawVal = rawYFields[0] || safeLabel;
    if (isCountAllToken(rawVal)) {
      const orderBy =
        granularity !== "raw" && !cfg.sortField
          ? "name ASC"
          : resolveGroupedOrderBy({
              sortField: cfg.sortField,
              sortDir: cfg.sortDir,
              safeLabel: granularity !== "raw" ? "name" : safeLabel,
              defaultOrderBy: defaultSingleOrderBy,
            });
      return pointsPlan(
        `SELECT ${labelExpr} as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY ${labelExpr}`,
        labelExpr,
        orderBy,
        granularity !== "raw"
      );
    }

    const safeVal = validateColumnIdentifier(rawVal, "yField");
    const orderBy =
      granularity !== "raw" && !cfg.sortField
        ? "name ASC"
        : resolveGroupedOrderBy({
            sortField: cfg.sortField,
            sortDir: cfg.sortDir,
            safeLabel: granularity !== "raw" ? "name" : safeLabel,
            defaultOrderBy: defaultSingleOrderBy,
            safeVal,
          });
    return pointsPlan(
      `SELECT ${labelExpr} as name, ${safeAgg}("${safeVal}") as value ${fromClause}${whereClause} GROUP BY ${labelExpr}`,
      labelExpr,
      orderBy,
      granularity !== "raw"
    );
  }

  const fallbackLimit = clampLimit(cfg.limit, 500, 500);
  return {
    sql: `SELECT * ${fromClause}${whereClause} LIMIT ${fallbackLimit}`,
    params,
    layer: safeLayer,
    table: safeTable,
  };
}

/**
 * Normalize raw PostgreSQL/Prisma rows for safe JSON serialization:
 * - bigint -> Number
 * - Date -> ISO date string
 * - PostgreSQL numeric/decimal strings -> Number (rounded up to 6 decimals)
 */
export function serializeQueryRows(rows: unknown[]): Record<string, unknown>[] {
  return JSON.parse(
    JSON.stringify(rows, (_key: string, value: unknown) => {
      if (typeof value === "bigint") return Number(value);
      if (value instanceof Date) return value.toISOString();
      return value;
    }),
    (_key: string, value: unknown) => {
      if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) {
        if (/^-?0\d+/.test(value)) {
          return value;
        }
        if (value.includes(".")) {
          if (value.length <= 20) {
            const n = Number(value);
            if (!Number.isNaN(n)) {
              return parseFloat(n.toFixed(6));
            }
          }
          return value;
        }
        const digitsOnly = value.startsWith("-") ? value.slice(1) : value;
        if (digitsOnly.length <= 15) {
          const n = Number(value);
          if (Number.isSafeInteger(n)) {
            return n;
          }
        }
      }
      return value;
    }
  ) as Record<string, unknown>[];
}

/**
 * Bronze CSV tables often store numbers and dates as TEXT, possibly blank. This makes
 * aggregates and casts skip values that do not parse instead of failing the query.
 */
function coerceTextColumns(sql: string): string {
  return sql
    .replace(
      /\b(SUM|AVG|MIN|MAX)\("([^"]+)"\)/g,
      (_m, fn: string, col: string) =>
        `${fn}(CASE WHEN TRIM(CAST("${col}" AS TEXT)) ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN CAST(TRIM(CAST("${col}" AS TEXT)) AS DOUBLE PRECISION) ELSE NULL END)`
    )
    .replace(
      /CAST\("([^"]+)" AS TIMESTAMP\)/g,
      (_m, col: string) =>
        `(CASE WHEN TRIM(CAST("${col}" AS TEXT)) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN CAST(TRIM(CAST("${col}" AS TEXT)) AS TIMESTAMP) ELSE NULL END)`
    )
    .replace(
      /CAST\("([^"]+)" AS DOUBLE PRECISION\)/g,
      (_m, col: string) =>
        `(CASE WHEN TRIM(CAST("${col}" AS TEXT)) ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN CAST(TRIM(CAST("${col}" AS TEXT)) AS DOUBLE PRECISION) ELSE NULL END)`
    );
}

const TEXT_COLUMN_ERROR_RE =
  /function (sum|avg)\(|invalid input syntax for type (timestamp|double precision|numeric)/i;

async function runWithCoercion(sql: string, params: unknown[]): Promise<{ rows: unknown[]; sql: string }> {
  try {
    return { rows: await prisma.$queryRawUnsafe<unknown[]>(sql, ...params), sql };
  } catch (err: unknown) {
    if (!TEXT_COLUMN_ERROR_RE.test(err instanceof Error ? err.message : "")) throw err;
    const coerced = coerceTextColumns(sql);
    return { rows: await prisma.$queryRawUnsafe<unknown[]>(coerced, ...params), sql: coerced };
  }
}

/** Reads the time span left after filters and picks a grouping for it. */
async function resolveAutoGranularity(cfg: WidgetQueryConfig): Promise<DateGranularity> {
  const source = parseWidgetSource(cfg);
  const column = cfg.groupBy || cfg.xField;
  if (!source || !column) return "raw";
  const safeCol = validateColumnIdentifier(column, "xField");
  const { whereClause, params } = buildWhereClause(cfg);
  try {
    const { rows } = await runWithCoercion(
      `SELECT CAST(EXTRACT(EPOCH FROM MAX(t) - MIN(t)) AS DOUBLE PRECISION) / 3600 as hours, ` +
        `BOOL_AND(t = DATE_TRUNC('day', t)) as date_only ` +
        `FROM (SELECT CAST("${safeCol}" AS TIMESTAMP) as t FROM "${source.layer}"."${source.table}"${whereClause}) span`,
      params
    );
    const span = rows[0] as { hours?: unknown; date_only?: unknown } | undefined;
    if (span?.hours === null || span?.hours === undefined) return "raw";
    return pickAutoGranularity(Number(span.hours), span.date_only === true);
  } catch {
    // Not a date column: draw its values as they are.
    return "raw";
  }
}

/**
 * Build, optionally tenant-verify, and execute a safe parameterized widget query.
 */
export async function executeSafeWidgetQuery(
  widgetType: string,
  cfg: WidgetQueryConfig,
  options?: { tenantId?: number; verifyTenantTable?: boolean }
): Promise<{ rows: Record<string, unknown>[]; sql: string; truncation?: TruncationInfo; paging?: PagingInfo }> {
  if ((widgetType || "").toUpperCase() === "TEXT") {
    return { rows: [], sql: "" };
  }

  const source = parseWidgetSource(cfg);
  if (!source) {
    return { rows: [], sql: "" };
  }

  const hasGlobalFilters = Array.isArray(cfg.globalFilters) && cfg.globalFilters.length > 0;
  const dateField = cfg.dateRange?.field?.trim();
  let effectiveCfg: WidgetQueryConfig = cfg;

  if (options?.verifyTenantTable || hasGlobalFilters || dateField) {
    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: source.layer.toUpperCase(),
        tableName: source.table,
        ...(options?.tenantId
          ? { OR: [{ tenantId: options.tenantId }, { tenantId: null }] }
          : options?.verifyTenantTable
          ? { tenantId: null }
          : {}),
      },
      select: { id: true, schema: true },
    });

    if (options?.verifyTenantTable && !tableMeta) {
      throw new Error("Table not accessible for this tenant");
    }

    // Dashboard-wide filters skip widgets whose table lacks the column.
    if ((hasGlobalFilters || dateField) && tableMeta?.schema) {
      const schemaCols = extractSchemaColumnNames(tableMeta.schema);
      if (schemaCols.size > 0) {
        effectiveCfg = { ...cfg };
        if (hasGlobalFilters) {
          effectiveCfg.globalFilters = cfg.globalFilters!.filter(
            (gf) => gf && typeof gf.field === "string" && schemaCols.has(gf.field.trim())
          );
        }
        if (dateField && !schemaCols.has(dateField)) delete effectiveCfg.dateRange;
      }
    }
  }

  if (
    String(effectiveCfg.dateGranularity ?? "").toLowerCase() === "auto" &&
    ["BAR", "LINE", "AREA", "COMBO"].includes(widgetType.toUpperCase())
  ) {
    effectiveCfg = { ...effectiveCfg, dateGranularity: await resolveAutoGranularity(effectiveCfg) };
  }

  let plan = buildSafeWidgetSql(widgetType, effectiveCfg);
  if (!plan) {
    return { rows: [], sql: "" };
  }

  let result = await runWithCoercion(plan.sql, plan.params);
  if (plan.page && plan.page.number > 1 && result.rows.length === 0) {
    // The data shrank below this page since the viewer opened it.
    plan = buildSafeWidgetSql(widgetType, { ...effectiveCfg, page: { ...effectiveCfg.page, number: 1 } }) ?? plan;
    result = await runWithCoercion(plan.sql, plan.params);
  }
  const rows = serializeQueryRows(result.rows);
  if (plan.page) {
    const { countSql, ...page } = plan.page;
    const seen = (page.number - 1) * page.size + rows.length;
    const total = rows.length < page.size ? seen : await countPoints(countSql, plan.params);
    return { rows, sql: result.sql, ...(total === undefined ? {} : { paging: { ...page, total } }) };
  }
  const truncation =
    plan.cut && rows.length >= plan.cut.limit ? await countCutPoints(plan.cut, plan.params) : undefined;
  return { rows, sql: result.sql, ...(truncation ? { truncation } : {}) };
}

async function countCutPoints(
  cut: NonNullable<SafeSqlPlan["cut"]>,
  params: unknown[]
): Promise<TruncationInfo | undefined> {
  const total = await countPoints(cut.countSql, params);
  return total !== undefined && total > cut.limit ? { shown: cut.limit, total, keeps: cut.keeps } : undefined;
}

async function countPoints(countSql: string, params: unknown[]): Promise<number | undefined> {
  try {
    const { rows } = await runWithCoercion(countSql, params);
    const total = Number((rows[0] as { total?: unknown } | undefined)?.total);
    return Number.isFinite(total) ? total : undefined;
  } catch {
    // The chart itself loaded; a missing count must not turn it into an error.
    return undefined;
  }
}

/**
 * Fetches underlying raw rows (up to 100) for a clicked chart data point (Drill-Down).
 */
export async function executeDrillDownQuery(
  cfg: WidgetQueryConfig,
  drillField: string,
  drillValue: string,
  options?: { tenantId?: number; verifyTenantTable?: boolean; limit?: number }
): Promise<{ rows: Record<string, unknown>[]; sql: string }> {
  const safeDrillField = validateColumnIdentifier(drillField, "Drill-down column");
  const mergedFilters: GlobalFilterItem[] = [
    ...(Array.isArray(cfg.globalFilters) ? cfg.globalFilters : []),
    { field: safeDrillField, value: String(drillValue), operator: "eq" },
  ];
  return executeSafeWidgetQuery(
    "TABLE",
    {
      ...cfg,
      globalFilters: mergedFilters,
      limit: clampLimit(options?.limit, 100, 100),
    },
    options
  );
}
