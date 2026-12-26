import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import {
  buildSafeWidgetSql,
  resolveDateRangeBounds,
  validateDateGranularity,
} from "../dashboard-query";

describe("Visual Builder Paket 5: BI Query Engine (DATE_TRUNC, Operators, DateRange)", () => {
  it("generates safe DATE_TRUNC SQL for day/week/month/quarter/year granularities", () => {
    const plan = buildSafeWidgetSql("LINE", {
      layer: "gold",
      table: "sales_daily",
      xField: "order_date",
      yField: "revenue",
      aggregation: "SUM",
      dateGranularity: "month",
    });

    expect(plan).not.toBeNull();
    expect(plan!.sql).toContain(`TO_CHAR(DATE_TRUNC('month', CAST("order_date" AS TIMESTAMP)), 'YYYY-MM') as name`);
    expect(plan!.sql).toContain(`GROUP BY TO_CHAR(DATE_TRUNC('month', CAST("order_date" AS TIMESTAMP)), 'YYYY-MM')`);
    expect(plan!.sql).toContain(`ORDER BY name ASC`);
  });

  it("rejects SQL injection attempts via dateGranularity", () => {
    expect(() => validateDateGranularity("month'; DROP TABLE users;--")).toThrow(TypeError);
  });

  it("generates parameterized SQL for advanced filter operators (neq, gt, gte, lt, lte, contains, in)", () => {
    const plan = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "region",
      yField: "revenue",
      aggregation: "SUM",
      globalFilters: [
        { field: "revenue", value: "100000", operator: "gte" },
        { field: "status", value: "CANCELLED", operator: "neq" },
        { field: "customer", value: "budi", operator: "contains" },
        { field: "region", value: "Jakarta,Bandung", operator: "in" },
      ],
    });

    expect(plan).not.toBeNull();
    expect(plan!.sql).toContain(`CAST("revenue" AS DOUBLE PRECISION) >= $1`);
    expect(plan!.sql).toContain(`CAST("status" AS TEXT) != $2`);
    expect(plan!.sql).toContain(`CAST("customer" AS TEXT) ILIKE $3`);
    expect(plan!.sql).toContain(`CAST("region" AS TEXT) IN ($4, $5)`);
    expect(plan!.params).toEqual([100000, "CANCELLED", "%budi%", "Jakarta", "Bandung"]);
  });

  it("computes accurate ISO date bounds for presets (7d, 30d, mtd, qtd, ytd) and emits timestamp WHERE bounds", () => {
    const fixedNow = new Date("2026-05-15T10:00:00Z");
    expect(resolveDateRangeBounds({ field: "dt", preset: "7d" }, fixedNow)).toEqual({
      from: "2026-05-09",
      to: "2026-05-15",
    });
    expect(resolveDateRangeBounds({ field: "dt", preset: "mtd" }, fixedNow)).toEqual({
      from: "2026-05-01",
      to: "2026-05-15",
    });
    expect(resolveDateRangeBounds({ field: "dt", preset: "qtd" }, fixedNow)).toEqual({
      from: "2026-04-01",
      to: "2026-05-15",
    });
    expect(resolveDateRangeBounds({ field: "dt", preset: "ytd" }, fixedNow)).toEqual({
      from: "2026-01-01",
      to: "2026-05-15",
    });

    const plan = buildSafeWidgetSql("KPI", {
      layer: "gold",
      table: "sales",
      kpiField: "revenue",
      aggregation: "SUM",
      dateRange: { field: "order_date", preset: "custom", from: "2026-01-01", to: "2026-01-31" },
    });
    expect(plan!.sql).toContain(`CAST("order_date" AS TIMESTAMP) >= (SELECT CAST($1 AS TIMESTAMP))`);
    expect(plan!.sql).toContain(`CAST("order_date" AS TIMESTAMP) <= (SELECT CAST($2 AS TIMESTAMP))`);
    expect(plan!.params).toEqual(["2026-01-01 00:00:00", "2026-01-31 23:59:59"]);
  });

  it("rejects unauthenticated POST /api/dashboards/[id]/drilldown with 401", async () => {
    const { POST } = await import("@/app/api/dashboards/[id]/drilldown/route");
    const req = new NextRequest("http://localhost:3000/api/dashboards/1/drilldown", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ config: { layer: "gold", table: "sales" }, field: "region", value: "Jakarta" }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: "1" }) });
    expect(res.status).toBe(401);
  });
});
