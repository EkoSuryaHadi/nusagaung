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

  const params: unknown[] = [];
  let whereClause = "";

  if (cfg.filterField) {
    const safeFilterCol = validateIdentifier(cfg.filterField, "filterField");
    if (cfg.filterValue !== undefined && cfg.filterValue !== "") {
      whereClause = ` WHERE CAST("${safeFilterCol}" AS TEXT) = $1`;
      params.push(String(cfg.filterValue));
    }
  }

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
    if (cfg.sortField) {
      const safeSortCol = validateIdentifier(cfg.sortField, "sortField");
      const safeSortDir = cfg.sortDir?.toUpperCase() === "DESC" ? "DESC" : "ASC";
      orderBy = ` ORDER BY "${safeSortCol}" ${safeSortDir}`;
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
      return {
        sql: `SELECT "${safeLabel}" as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY value DESC LIMIT 50`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const safeVal = validateIdentifier(rawVal, "yField");
    return {
      sql: `SELECT "${safeLabel}" as name, ${safeAgg}("${safeVal}") as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY value DESC LIMIT 50`,
      params,
      layer: safeLayer,
      table: safeTable,
    };
  }

  if (type === "BAR" || type === "LINE" || type === "AREA") {
    const safeLimit = clampLimit(cfg.limit, 200, 200);
    let orderBy: string;

    if (cfg.sortField) {
      const safeSortCol = validateIdentifier(cfg.sortField, "sortField");
      const safeSortDir = cfg.sortDir?.toUpperCase() === "DESC" ? "DESC" : "ASC";
      orderBy = `"${safeSortCol}" ${safeSortDir}`;
    } else if (type === "LINE" || type === "AREA") {
      orderBy = `"${safeLabel}" ASC`;
    } else {
      orderBy = "value DESC";
    }

    if (safeAgg === "COUNT") {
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
      const multiOrderBy = cfg.sortField ? orderBy : `"${safeLabel}" ASC`;
      return {
        sql: `SELECT "${safeLabel}" as name, ${metricSelects} ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${multiOrderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const rawVal = rawYFields[0] || safeLabel;
    if (isCountAllToken(rawVal)) {
      return {
        sql: `SELECT "${safeLabel}" as name, COUNT(*) as value ${fromClause}${whereClause} GROUP BY "${safeLabel}" ORDER BY ${orderBy} LIMIT ${safeLimit}`,
        params,
        layer: safeLayer,
        table: safeTable,
      };
    }

    const safeVal = validateIdentifier(rawVal, "yField");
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
  const plan = buildSafeWidgetSql(widgetType, cfg);
  if (!plan) {
    return { rows: [], sql: "" };
  }

  if (options?.verifyTenantTable) {
    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: plan.layer.toUpperCase(),
        tableName: plan.table,
        ...(options.tenantId
          ? { OR: [{ tenantId: options.tenantId }, { tenantId: null }] }
          : { tenantId: null }),
      },
      select: { id: true },
    });

    if (!tableMeta) {
      throw new Error("Table not accessible for this tenant");
    }
  }

  const rawRows = await prisma.$queryRawUnsafe<unknown[]>(plan.sql, ...plan.params);
  return {
    rows: serializeQueryRows(rawRows),
    sql: plan.sql,
  };
}
