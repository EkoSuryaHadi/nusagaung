import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScopeWithLegacy } from "@/lib/read-scope";
import {
  executeSafeWidgetQuery,
  validateFilterOperator,
  type DateRangeFilter,
  type GlobalFilterItem,
  type PagingInfo,
  type TruncationInfo,
  type WidgetQueryConfig,
} from "@/lib/dashboard-query";
import { applyRoleMasking } from "@/lib/masking";
import { CACHE_PREFIXES, DEFAULT_TTL, generateCacheKey, withCache } from "@/lib/cache";

function sanitizeGlobalFilters(raw: unknown): GlobalFilterItem[] {
  if (!Array.isArray(raw)) return [];
  const result: GlobalFilterItem[] = [];
  for (const item of raw) {
    if (result.length >= 10) break;
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      if (typeof rec.field === "string" && rec.value !== undefined && rec.value !== null) {
        const field = rec.field.trim();
        const value = String(rec.value);
        if (field !== "" && value !== "") {
          result.push({
            field,
            value,
            operator:
              typeof rec.operator === "string" ? validateFilterOperator(rec.operator) : undefined,
          });
        }
      }
    }
  }
  return result;
}

function sanitizeDateRange(raw: unknown): DateRangeFilter | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.field !== "string" || !rec.field.trim()) return undefined;
  return {
    field: rec.field.trim(),
    preset: typeof rec.preset === "string" ? (rec.preset as DateRangeFilter["preset"]) : undefined,
    from: typeof rec.from === "string" ? rec.from : undefined,
    to: typeof rec.to === "string" ? rec.to : undefined,
  };
}

function mergeGlobalFilters(
  cfg: WidgetQueryConfig,
  topLevelFilters: GlobalFilterItem[],
  topLevelDateRange?: DateRangeFilter
): WidgetQueryConfig {
  const existing = Array.isArray(cfg.globalFilters) ? cfg.globalFilters : [];
  const merged = sanitizeGlobalFilters([...existing, ...topLevelFilters]);
  const next: WidgetQueryConfig = { ...cfg };
  if (merged.length === 0) {
    delete next.globalFilters;
  } else {
    next.globalFilters = merged;
  }
  if (topLevelDateRange && !next.dateRange) {
    next.dateRange = topLevelDateRange;
  }
  return next;
}

interface BatchWidgetInput {
  id: number | string;
  type: string;
  config?: WidgetQueryConfig | string;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  if (id !== "preview") {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      return NextResponse.json({ error: "Invalid dashboard ID" }, { status: 400 });
    }

    const dashboard = await prisma.dashboard.findFirst({
      where: {
        id: parsedId,
        ...readScopeWithLegacy(session),
      },
      select: { id: true },
    });

    if (!dashboard) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  }

  try {
    const body = await req.json();
    const { widgetType, config, widgets, query, layer, table, globalFilters, dateRange } = body ?? {};
    const sanitizedGlobalFilters = sanitizeGlobalFilters(globalFilters);
    const sanitizedDateRange = sanitizeDateRange(dateRange);

    // Reject raw client SQL
    if (query && !widgetType && !config && !Array.isArray(widgets)) {
      return NextResponse.json(
        { error: "Raw SQL queries are not permitted. Send structured widget configuration." },
        { status: 400 }
      );
    }

    const queryOptions = {
      tenantId: session.tenantId ?? undefined,
      verifyTenantTable: true,
    };

    // Batch parallel fetch mode
    if (Array.isArray(widgets)) {
      if (widgets.length > 50) {
        return NextResponse.json(
          { error: "Too many widgets in batch (max 50)" },
          { status: 400 }
        );
      }
      const runBatch = async () => {
        const entries = await Promise.all(
          (widgets as BatchWidgetInput[]).map(async (w) => {
            const key = String(w.id);
            try {
              const cfg: WidgetQueryConfig =
                typeof w.config === "string" ? JSON.parse(w.config || "{}") : w.config || {};
              const { rows, truncation, paging } = await executeSafeWidgetQuery(
                w.type || "TABLE",
                mergeGlobalFilters(cfg, sanitizedGlobalFilters, sanitizedDateRange),
                queryOptions
              );
              const { rows: masked } = applyRoleMasking(rows, session.role);
              return [key, { rows: masked, truncation, paging }] as const;
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : "Query execution failed";
              return [key, { rows: [], error: message }] as const;
            }
          })
        );

        return Object.fromEntries(entries) as Record<
          string,
          { rows: Record<string, unknown>[]; truncation?: TruncationInfo; paging?: PagingInfo; error?: string }
        >;
      };

      if (id !== "preview" && process.env.REDIS_URL) {
        const payloadHash = crypto
          .createHash("sha256")
          .update(
            JSON.stringify({
              widgets,
              globalFilters: sanitizedGlobalFilters,
              dateRange: sanitizedDateRange,
            })
          )
          .digest("hex")
          .slice(0, 16);
        const cacheKey = generateCacheKey(
          CACHE_PREFIXES.DASHBOARD_DATA,
          id,
          String(session.tenantId ?? "default"),
          session.role,
          payloadHash
        );
        const results = await withCache(cacheKey, DEFAULT_TTL.DASHBOARD_DATA, runBatch);
        return NextResponse.json({ results });
      }

      const results = await runBatch();
      return NextResponse.json({ results });
    }

    // Single widget preview / fetch mode
    let resolvedType: string | undefined = widgetType;
    let resolvedConfig: WidgetQueryConfig | undefined =
      typeof config === "string" ? JSON.parse(config || "{}") : config;

    if (!resolvedType && !resolvedConfig && layer && table) {
      resolvedType = "TABLE";
      resolvedConfig = { layer, table };
    }

    if (!resolvedType || !resolvedConfig) {
      return NextResponse.json(
        { error: "widgetType and config (or widgets array) are required" },
        { status: 400 }
      );
    }

    const { rows, sql, truncation, paging } = await executeSafeWidgetQuery(
      resolvedType,
      mergeGlobalFilters(resolvedConfig, sanitizedGlobalFilters, sanitizedDateRange),
      queryOptions
    );
    const { rows: maskedRows } = applyRoleMasking(rows, session.role);
    return NextResponse.json({ rows: maskedRows, sql, truncation, paging });
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "Query execution failed";
    if (message === "Table not accessible for this tenant") {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
