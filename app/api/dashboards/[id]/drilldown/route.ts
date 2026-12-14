import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { executeDrillDownQuery, type WidgetQueryConfig } from "@/lib/dashboard-query";
import { applyRoleMasking } from "@/lib/masking";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsedId = parseInt(id, 10);
  if (isNaN(parsedId)) {
    return NextResponse.json({ error: "Invalid dashboard ID" }, { status: 400 });
  }

  const dashboard = await prisma.dashboard.findFirst({
    where: {
      id: parsedId,
      userId: session.userId,
      ...(session.tenantId ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] } : {}),
    },
    select: { id: true },
  });
  if (!dashboard) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { config, field, value, globalFilters, dateRange } = body ?? {};
    if (!config || !field || value === undefined || value === null) {
      return NextResponse.json(
        { error: "config, field, and value are required for drill-down" },
        { status: 400 }
      );
    }

    const parsedConfig: WidgetQueryConfig =
      typeof config === "string" ? JSON.parse(config || "{}") : config;

    const { rows } = await executeDrillDownQuery(
      {
        ...parsedConfig,
        globalFilters: Array.isArray(globalFilters) ? globalFilters : parsedConfig.globalFilters,
        dateRange: dateRange || parsedConfig.dateRange,
      },
      String(field),
      String(value),
      {
        tenantId: session.tenantId ?? undefined,
        verifyTenantTable: true,
        limit: 100,
      }
    );

    const { rows: maskedRows, piiMasked } = applyRoleMasking(rows, session.role);
    return NextResponse.json({ rows: maskedRows, count: maskedRows.length, piiMasked });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Drill-down query failed";
    if (message === "Table not accessible for this tenant") {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
