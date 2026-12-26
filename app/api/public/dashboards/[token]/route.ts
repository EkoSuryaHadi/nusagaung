import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { executeSafeWidgetQuery, type TruncationInfo, type WidgetQueryConfig } from "@/lib/dashboard-query";
import { maskDataSet } from "@/lib/masking";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const dashboard = await prisma.dashboard.findFirst({
    where: { shareToken: token, isPublic: true },
    include: { widgets: { orderBy: { createdAt: "asc" } } },
  });

  if (!dashboard) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Load data for each widget via the safe query engine
  const widgetsWithData = await Promise.all(
    dashboard.widgets.map(async (w) => {
      const cfg: WidgetQueryConfig = JSON.parse(w.config || "{}");

      // TEXT widgets don't need data
      if (w.type === "TEXT") {
        return {
          id: w.id,
          type: w.type,
          title: w.title,
          gridX: w.gridX,
          gridY: w.gridY,
          gridW: w.gridW,
          gridH: w.gridH,
          cfg,
          rows: [],
        };
      }

      let rows: Record<string, unknown>[] = [];
      let truncation: TruncationInfo | undefined;
      try {
        const result = await executeSafeWidgetQuery(w.type, cfg, {
          tenantId: dashboard.tenantId ?? undefined,
          verifyTenantTable: Boolean(dashboard.tenantId),
        });
        // Always mask PII columns on public unauthenticated dashboards
        rows = maskDataSet(result.rows);
        truncation = result.truncation;
      } catch {
        rows = [];
      }

      return {
        id: w.id,
        type: w.type,
        title: w.title,
        gridX: w.gridX,
        gridY: w.gridY,
        gridW: w.gridW,
        gridH: w.gridH,
        cfg,
        rows,
        truncation,
      };
    })
  );

  return NextResponse.json({
    name: dashboard.name,
    description: dashboard.description,
    widgets: widgetsWithData,
  });
}
