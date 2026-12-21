import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { buildSafeWidgetSql } from "../dashboard-query";
import { buildHeuristicDashboard } from "../ai-dashboard-generator";

describe("Visual Builder Paket 6: Advanced Charts (COMBO, GAUGE) & AI Dashboard Generator", () => {
  it("builds safe multi-series SQL for COMBO chart and aggregate SQL for GAUGE", () => {
    const comboPlan = buildSafeWidgetSql("COMBO", {
      layer: "gold",
      table: "sales_monthly",
      xField: "order_date",
      yFields: ["revenue", "margin_pct"],
      aggregation: "SUM",
      dateGranularity: "month",
    });
    expect(comboPlan).not.toBeNull();
    expect(comboPlan!.sql).toContain(`SUM("revenue") as "revenue", SUM("margin_pct") as "margin_pct"`);
    expect(comboPlan!.sql).toContain(`DATE_TRUNC('month'`);

    const gaugePlan = buildSafeWidgetSql("GAUGE", {
      layer: "gold",
      table: "sales_monthly",
      kpiField: "revenue",
      aggregation: "SUM",
    });
    expect(gaugePlan).not.toBeNull();
    expect(gaugePlan!.sql).toBe(`SELECT SUM("revenue") as "revenue" FROM "gold"."sales_monthly"`);
  });

  it("generates a balanced 12-column heuristic dashboard offline with KPIs, COMBO/AREA, PIE, and TABLE", () => {
    const generated = buildHeuristicDashboard(
      "gold/sales_summary",
      "Sales Summary",
      [
        { name: "order_date", type: "timestamp" },
        { name: "province", type: "text" },
        { name: "revenue", type: "numeric" },
        { name: "profit", type: "numeric" },
      ],
      "Monitoring penjualan bulanan"
    );

    // The prompt is surfaced in the summary TEXT widget ("Fokus"), not in the dashboard title.
    expect(generated.name).toBe("Dashboard Sales Summary");
    const summary = generated.widgets.find((w) => w.type === "TEXT");
    expect(String(summary?.config.content)).toContain("Monitoring penjualan bulanan");
    expect(generated.widgets.length).toBeGreaterThanOrEqual(5);
    expect(generated.widgets.some((w) => w.type === "KPI")).toBe(true);
    expect(generated.widgets.some((w) => w.type === "COMBO")).toBe(true);
    expect(generated.widgets.some((w) => w.type === "PIE")).toBe(true);
    expect(generated.widgets.some((w) => w.type === "TABLE")).toBe(true);
    // Currency auto-detection
    const revenueKpi = generated.widgets.find(
      (w) => w.type === "KPI" && w.config.kpiField === "revenue"
    );
    expect(revenueKpi?.config.numberFormat).toBe("currency_idr");
  });

  it("rejects unauthenticated POST /api/dashboards/ai-generate with 401", async () => {
    const { POST } = await import("@/app/api/dashboards/ai-generate/route");
    const req = new NextRequest("http://localhost:3000/api/dashboards/ai-generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dataSource: "gold/sales", prompt: "Ringkasan" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });
});
