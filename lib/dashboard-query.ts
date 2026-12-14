import { prisma } from "@/lib/prisma";
import { validateAggFn, validateIdentifier, validateLayer } from "@/lib/queryGuard";

export type DashboardWidgetType =
  | "LINE"
  | "BAR"
  | "PIE"
  | "AREA"
  | "KPI"
  | "TABLE"
  | "TEXT";

export interface GlobalFilterItem {
  field: string;
  value: string;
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
  globalFilters?: GlobalFilterItem[];
  sortField?: string;
  sortDir?: string;
  limit?: number;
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
 * Strictly validate sort direction to either "ASC" or "DESC".
 */
export function validateSortDir(dir?: string): "ASC" | "DESC" {
  return typeof dir === "string" && dir.toUpperCase().trim() === "DESC" ? "DESC" : "ASC";
}

function buildWhereClause(cfg: WidgetQueryConfig): { whereClause: string; params: unknown[] } {
  const activeFilters: GlobalFilterItem[] = [];

  if (typeof cfg.filterField === "string" && cfg.filterField.trim() !== "") {
    if (cfg.filterValue !== undefined && cfg.filterValue !== null && String(cfg.filterValue) !== "") {
      activeFilters.push({ field: cfg.filterField.trim(), value: String(cfg.filterValue) });
    } else {
      validateIdentifier(cfg.filterField.trim(), "Filter column");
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
        activeFilters.push({ field: gf.field.trim(), value: String(gf.value) });
      }
    }
  }

  if (activeFilters.length === 0) {
    return { whereClause: "", params: [] };
  }

  const conditions: string[] = [];
  const params: unknown[] = [];

  activeFilters.forEach((f, idx) => {
    const safeCol = validateIdentifier(f.field, "Filter column");
    conditions.push(`CAST("${safeCol}" AS TEXT) = $${idx + 1}`);
    params.push(f.value);
  });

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

  const safeSort = validateIdentifier(rawSort, "Sort column");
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

  if (type === "KPI") {
    const rawKpiCol = cfg.kpiField || cfg.xField;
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

    const safeCol = validateIdentifier(rawKpiCol, "kpiField");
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
      const safeSortCol = validateIdentifier(cfg.sortField.trim(), "Sort column");
      orderBy = ` ORDER BY "${safeSortCol}" ${validateSortDir(cfg.sortDir)}`;
    }

    return {
      sql: `SELECT * ${fromClause}${whereClause}${orderBy} LIMIT ${safeLimit}`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  const safeAgg = cfg.aggregation ? validateAggFn(cfg.aggregation) : "SUM";
  const safeLabel = validateIdentifier(cfg.groupBy || cfg.xField || "name", "xField");
  const rawYFields =
    Array.isArray(cfg.yFields) && cfg.yFields.length > 0
      ? cfg.yFields
      : cfg.yField
      ? [cfg.yField]
      : [];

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

    const safeVal = validateIdentifier(rawVal, "yField");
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

  if (type === "BAR" || type === "LINE" || type === "AREA") {
    const safeLimit = clampLimit(cfg.limit, 200, 200);
    const defaultSingleOrderBy =
      type === "LINE" || type === "AREA" ? `"${safeLabel}" ASC` : "value DESC";

    if (safeAgg === "COUNT") {
      const orderBy = resolveGroupedOrderBy({
        sortField: cfg.sortField,
        sortDir: cfg.sortDir,
        safeLabel,
        defaultOrderBy: defaultSingleOrderBy,
      });
      return {
        sql: `SELECT "${safeLabel}" as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    if (rawYFields.length > 1) {
      const safeYFields = rawYFields.map((f) => validateIdentifier(f, "yFields"));
      const metricSelects = safeYFields
        .map((f) => `${safeAgg}("${f}") as "${f}"`)
        .join(", ");
      const multiOrderBy = resolveGroupedOrderBy({
        sortField: cfg.sortField,
        sortDir: cfg.sortDir,
        safeLabel,
        defaultOrderBy: `"${safeLabel}" ASC`,
        safeYFields,
      });
      return {
        sql: `SELECT "${safeLabel}" as name, ${metricSelects} ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${multiOrderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const rawVal = rawYFields[0] || safeLabel;
    if (isCountAllToken(rawVal)) {
      const orderBy = resolveGroupedOrderBy({
        sortField: cfg.sortField,
        sortDir: cfg.sortDir,
        safeLabel,
        defaultOrderBy: defaultSingleOrderBy,
      });
      return {
        sql: `SELECT "${safeLabel}" as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const safeVal = validateIdentifier(rawVal, "yField");
    const orderBy = resolveGroupedOrderBy({
      sortField: cfg.sortField,
      sortDir: cfg.sortDir,
      safeLabel,
      defaultOrderBy: defaultSingleOrderBy,
      safeVal,
    });
    return {
      sql: `SELECT "${safeLabel}" as name, ${safeAgg}("${safeVal}") as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT ${safeLimit}`,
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

  const rawRows = await prisma.$queryRawUnsafe<unknown[]>(plan.sql, ...plan.params);
  return {
    rows: serializeQueryRows(rawRows),
    sql: plan.sql,
  };
}
