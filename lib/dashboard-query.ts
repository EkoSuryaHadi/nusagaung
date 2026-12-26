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

export type DateGranularity = "raw" | "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";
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
}

export interface SafeSqlPlan {
  sql: string;
  params: unknown[];
  layer: string;
  table: string;
}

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

const VALID_DATE_GRANULARITIES: Record<Exclude<DateGranularity, "raw">, string> = {
  minute: "YYYY-MM-DD HH24:MI",
  hour: "YYYY-MM-DD HH24:00",
  day: "YYYY-MM-DD",
  week: 'IYYY-"W"IW',
  month: "YYYY-MM",
  quarter: 'YYYY-"Q"Q',
  year: "YYYY",
};

export function validateDateGranularity(raw?: string): DateGranularity {
  if (!raw || typeof raw !== "string") return "raw";
  const norm = raw.toLowerCase().trim() as DateGranularity;
  if (norm === "raw" || norm in VALID_DATE_GRANULARITIES) return norm;
  throw new TypeError(`Invalid dateGranularity "${raw}".`);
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
    const maxRows = type === "PIE" ? 50 : clampLimit(cfg.limit, 200, 200);
    const counted = distinctCountSql({
      column: validateColumnIdentifier(column, "yField"),
      from: `${fromClause}${whereClause}`,
      alias: "value",
      key: { expr: labelExpr, alias: "name" },
    });
    return {
      sql: `${counted} ORDER BY ${orderBy} LIMIT ${maxRows}`,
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
    const safeLimit = clampLimit(cfg.limit, 200, 200);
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
      return {
        sql: `SELECT ${labelExpr} as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY ${labelExpr} ORDER BY ${orderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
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
      return {
        sql: `SELECT ${labelExpr} as name, ${metricSelects} ${fromClause}${whereClause} GROUP BY ${labelExpr} ORDER BY ${multiOrderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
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
      return {
        sql: `SELECT ${labelExpr} as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY ${labelExpr} ORDER BY ${orderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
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
    return {
      sql: `SELECT ${labelExpr} as name, ${safeAgg}("${safeVal}") as value ${fromClause}${whereClause} GROUP BY ${labelExpr} ORDER BY ${orderBy} LIMIT ${safeLimit}`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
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
 * Build, optionally tenant-verify, and execute a safe parameterized widget query.
 */
export async function executeSafeWidgetQuery(
  widgetType: string,
  cfg: WidgetQueryConfig,
  options?: { tenantId?: number; verifyTenantTable?: boolean }
): Promise<{ rows: Record<string, unknown>[]; sql: string }> {
  if ((widgetType || "").toUpperCase() === "TEXT") {
    return { rows: [], sql: "" };
  }

  const source = parseWidgetSource(cfg);
  if (!source) {
    return { rows: [], sql: "" };
  }

  const hasGlobalFilters = Array.isArray(cfg.globalFilters) && cfg.globalFilters.length > 0;
  let effectiveCfg: WidgetQueryConfig = cfg;

  if (options?.verifyTenantTable || hasGlobalFilters) {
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

    if (hasGlobalFilters && tableMeta?.schema) {
      const schemaCols = extractSchemaColumnNames(tableMeta.schema);
      if (schemaCols.size > 0) {
        effectiveCfg = {
          ...cfg,
          globalFilters: cfg.globalFilters!.filter(
            (gf) => gf && typeof gf.field === "string" && schemaCols.has(gf.field.trim())
          ),
        };
      }
    }
  }

  const plan = buildSafeWidgetSql(widgetType, effectiveCfg);
  if (!plan) {
    return { rows: [], sql: "" };
  }

  let rawRows: unknown[];
  try {
    rawRows = await prisma.$queryRawUnsafe<unknown[]>(plan.sql, ...plan.params);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    // Bronze CSV tables often store numeric & date values in TEXT columns (with possible blanks).
    // Safely coerce numeric aggregates and timestamp casts on retry so widgets render cleanly.
    if (/function (sum|avg)\(|invalid input syntax for type (timestamp|double precision|numeric)/i.test(msg)) {
      const coercedSql = plan.sql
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
      rawRows = await prisma.$queryRawUnsafe<unknown[]>(coercedSql, ...plan.params);
      return {
        rows: serializeQueryRows(rawRows),
        sql: coercedSql,
      };
    }
    throw err;
  }
  return {
    rows: serializeQueryRows(rawRows),
    sql: plan.sql,
  };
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
