import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

const mockFindFirst = vi.fn();
const mockQueryRawUnsafe = vi.fn();
const mockDashboardFindFirst = vi.fn();
const mockDashboardUpdate = vi.fn();
const mockWidgetDeleteMany = vi.fn();
const mockTransaction = vi.fn();
const mockGetSession = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lakehouseTable: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
    },
    dashboard: {
      findFirst: (...args: unknown[]) => mockDashboardFindFirst(...args),
      update: (...args: unknown[]) => mockDashboardUpdate(...args),
    },
    dashboardWidget: {
      deleteMany: (...args: unknown[]) => mockWidgetDeleteMany(...args),
    },
    $transaction: (...args: unknown[]) => mockTransaction(...args),
    $queryRawUnsafe: (...args: unknown[]) => mockQueryRawUnsafe(...args),
  },
}));

vi.mock("@/lib/auth", () => ({
  getSession: () => mockGetSession(),
}));

import {
  parseWidgetSource,
  buildSafeWidgetSql,
  serializeQueryRows,
  executeSafeWidgetQuery,
} from "@/lib/dashboard-query";
import { PUT as putDashboard } from "@/app/api/dashboards/[id]/route";
import { POST as postDashboardData } from "@/app/api/dashboards/[id]/data/route";

describe("dashboard-query: parseWidgetSource", () => {
  it("parses explicit layer and table", () => {
    expect(parseWidgetSource({ layer: "GOLD", table: "sales_summary" })).toEqual({
      layer: "gold",
      table: "sales_summary",
    });
  });

  it("parses dataSource in layer/table format", () => {
    expect(parseWidgetSource({ dataSource: "silver/clean_orders" })).toEqual({
      layer: "silver",
      table: "clean_orders",
    });
  });

  it("returns null when source is missing", () => {
    expect(parseWidgetSource({})).toBeNull();
  });

  it("throws on invalid layer", () => {
    expect(() => parseWidgetSource({ layer: "public", table: "users" })).toThrow(TypeError);
  });

  it("throws on malicious table name", () => {
    expect(() =>
      parseWidgetSource({ layer: "gold", table: "sales; DROP TABLE users" })
    ).toThrow(TypeError);
  });
});

describe("dashboard-query: buildSafeWidgetSql", () => {
  it("returns null for TEXT widgets", () => {
    expect(buildSafeWidgetSql("TEXT", { layer: "gold", table: "sales" })).toBeNull();
  });

  it("returns null when layer/table is missing", () => {
    expect(buildSafeWidgetSql("BAR", { xField: "region", yField: "revenue" })).toBeNull();
  });

  it("builds KPI SUM query with parameterized WHERE filter", () => {
    const plan = buildSafeWidgetSql("KPI", {
      dataSource: "gold/sales",
      kpiField: "revenue",
      aggregation: "SUM",
      filterField: "region",
      filterValue: "Jakarta",
    });
    expect(plan).not.toBeNull();
    expect(plan!.sql).toBe(
      `SELECT SUM("revenue") as "revenue" FROM "gold"."sales" WHERE CAST("region" AS TEXT) = $1`
    );
    expect(plan!.params).toEqual(["Jakarta"]);
    expect(plan!.layer).toBe("gold");
    expect(plan!.table).toBe("sales");
  });

  it("builds KPI COUNT(*) cleanly without failing identifier validation", () => {
    const planStar = buildSafeWidgetSql("KPI", {
      layer: "gold",
      table: "orders",
      kpiField: "COUNT(*)",
      aggregation: "COUNT",
    });
    expect(planStar!.sql).toBe(`SELECT COUNT(*) as "count" FROM "gold"."orders"`);

    const planWildcard = buildSafeWidgetSql("KPI", {
      layer: "gold",
      table: "orders",
      kpiField: "*",
    });
    expect(planWildcard!.sql).toBe(`SELECT COUNT(*) as "count" FROM "gold"."orders"`);

    const planCountNoField = buildSafeWidgetSql("KPI", {
      layer: "gold",
      table: "orders",
      aggregation: "COUNT",
    });
    expect(planCountNoField!.sql).toBe(`SELECT COUNT(*) as "count" FROM "gold"."orders"`);
  });

  it("builds BAR single-series and multi-series queries", () => {
    const single = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "category",
      yField: "amount",
      aggregation: "SUM",
    });
    expect(single!.sql).toBe(
      `SELECT "category" as name, SUM("amount") as value FROM "gold"."sales" GROUP BY "category" ORDER BY value DESC LIMIT 200`
    );

    const multi = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "month",
      yFields: ["revenue", "profit"],
      aggregation: "AVG",
    });
    expect(multi!.sql).toBe(
      `SELECT "month" as name, AVG("revenue") as "revenue", AVG("profit") as "profit" FROM "gold"."sales" GROUP BY "month" ORDER BY "month" ASC LIMIT 200`
    );
  });

  it("builds LINE and AREA queries ordered ASC by label", () => {
    const line = buildSafeWidgetSql("LINE", {
      layer: "silver",
      table: "metrics",
      xField: "date",
      yField: "visits",
      aggregation: "SUM",
    });
    expect(line!.sql).toBe(
      `SELECT "date" as name, SUM("visits") as value FROM "silver"."metrics" GROUP BY "date" ORDER BY "date" ASC LIMIT 200`
    );

    const area = buildSafeWidgetSql("AREA", {
      layer: "silver",
      table: "metrics",
      xField: "date",
      yField: "visits",
      aggregation: "COUNT",
    });
    expect(area!.sql).toBe(
      `SELECT "date" as name, COUNT(*) as value FROM "silver"."metrics" GROUP BY "date" ORDER BY "date" ASC LIMIT 200`
    );
  });

  it("builds PIE query with LIMIT 50", () => {
    const pieSum = buildSafeWidgetSql("PIE", {
      layer: "gold",
      table: "sales",
      xField: "region",
      yField: "revenue",
      aggregation: "SUM",
    });
    expect(pieSum!.sql).toBe(
      `SELECT "region" as name, SUM("revenue") as value FROM "gold"."sales" GROUP BY "region" ORDER BY value DESC LIMIT 50`
    );

    const pieCount = buildSafeWidgetSql("PIE", {
      layer: "gold",
      table: "sales",
      xField: "region",
      aggregation: "COUNT",
    });
    expect(pieCount!.sql).toBe(
      `SELECT "region" as name, COUNT(*) as value FROM "gold"."sales" GROUP BY "region" ORDER BY value DESC LIMIT 50`
    );
  });

  it("builds TABLE query with clamped limit (1..500)", () => {
    const defaultTable = buildSafeWidgetSql("TABLE", {
      layer: "bronze",
      table: "raw_events",
    });
    expect(defaultTable!.sql).toBe(`SELECT * FROM "bronze"."raw_events" LIMIT 500`);

    const cappedTable = buildSafeWidgetSql("TABLE", {
      layer: "bronze",
      table: "raw_events",
      limit: 99999,
    });
    expect(cappedTable!.sql).toBe(`SELECT * FROM "bronze"."raw_events" LIMIT 500`);

    const minTable = buildSafeWidgetSql("TABLE", {
      layer: "bronze",
      table: "raw_events",
      limit: -5,
    });
    expect(minTable!.sql).toBe(`SELECT * FROM "bronze"."raw_events" LIMIT 1`);
  });

  it("rejects SQL injection attempts in layer, table, columns, and aggregation", () => {
    expect(() =>
      buildSafeWidgetSql("TABLE", { layer: "public", table: "users" })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("TABLE", { layer: "gold", table: "sales; DROP TABLE users" })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("BAR", {
        layer: "gold",
        table: "sales",
        xField: 'id" OR 1=1--',
        yField: "amount",
      })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("BAR", {
        layer: "gold",
        table: "sales",
        xField: "region",
        yField: "amount",
        filterField: 'id" OR 1=1--',
        filterValue: "test",
      })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("KPI", {
        layer: "gold",
        table: "sales",
        kpiField: "amount",
        aggregation: "SUM; DROP",
      })
    ).toThrow(TypeError);
  });

  it("never interpolates malicious filterValue into SQL string", () => {
    const payload = "'; DROP TABLE users; --";
    const plan = buildSafeWidgetSql("KPI", {
      layer: "gold",
      table: "sales",
      kpiField: "amount",
      aggregation: "SUM",
      filterField: "region",
      filterValue: payload,
    });
    expect(plan!.sql).not.toContain("DROP TABLE");
    expect(plan!.sql).toContain("$1");
    expect(plan!.params).toEqual([payload]);
  });
});

describe("dashboard-query: serializeQueryRows", () => {
  it("converts bigint, numeric strings, and Date values", () => {
    const date = new Date("2026-06-15T12:00:00.000Z");
    const serialized = serializeQueryRows([
      {
        count: BigInt(42),
        total: "1234.56789012",
        integerStr: "99",
        created: date,
        label: "Jakarta",
      },
    ]);
    expect(serialized).toEqual([
      {
        count: 42,
        total: 1234.56789,
        integerStr: 99,
        created: "2026-06-15T12:00:00.000Z",
        label: "Jakarta",
      },
    ]);
  });

  it("preserves leading-zero strings and >15-digit numeric IDs while converting normal numbers", () => {
    const serialized = serializeQueryRows([
      {
        phone: "08123456789",
        postalCode: "01234",
        negLeadingZero: "-0123",
        nik: "3171012345678901",
        count: "42",
        zero: "0",
        decimal: "123.45",
        negDecimal: "-0.75",
      },
    ]);
    expect(serialized).toEqual([
      {
        phone: "08123456789",
        postalCode: "01234",
        negLeadingZero: "-0123",
        nik: "3171012345678901",
        count: 42,
        zero: 0,
        decimal: 123.45,
        negDecimal: -0.75,
      },
    ]);
  });
});

describe("dashboard-query: executeSafeWidgetQuery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces tenant table verification when verifyTenantTable is true", async () => {
    mockFindFirst.mockResolvedValueOnce(null);

    await expect(
      executeSafeWidgetQuery(
        "TABLE",
        { layer: "gold", table: "secret_table" },
        { tenantId: 7, verifyTenantTable: true }
      )
    ).rejects.toThrow("Table not accessible for this tenant");

    expect(mockQueryRawUnsafe).not.toHaveBeenCalled();
  });

  it("enforces tenantId: null lookup when verifyTenantTable is true and tenantId is undefined", async () => {
    mockFindFirst.mockResolvedValueOnce(null);

    await expect(
      executeSafeWidgetQuery(
        "TABLE",
        { layer: "gold", table: "tenant_private_table" },
        { tenantId: undefined, verifyTenantTable: true }
      )
    ).rejects.toThrow("Table not accessible for this tenant");

    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          layer: "GOLD",
          tableName: "tenant_private_table",
          tenantId: null,
        },
      })
    );
    expect(mockQueryRawUnsafe).not.toHaveBeenCalled();
  });

  it("executes parameterized query when tenant table is accessible", async () => {
    mockFindFirst.mockResolvedValueOnce({ id: 1 });
    mockQueryRawUnsafe.mockResolvedValueOnce([{ revenue: BigInt(500) }]);

    const result = await executeSafeWidgetQuery(
      "KPI",
      {
        layer: "gold",
        table: "sales",
        kpiField: "revenue",
        aggregation: "SUM",
        filterField: "region",
        filterValue: "Bandung",
      },
      { tenantId: 7, verifyTenantTable: true }
    );

    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          layer: "GOLD",
          tableName: "sales",
          OR: [{ tenantId: 7 }, { tenantId: null }],
        },
      })
    );
    expect(mockQueryRawUnsafe).toHaveBeenCalledWith(
      `SELECT SUM("revenue") as "revenue" FROM "gold"."sales" WHERE CAST("region" AS TEXT) = $1`,
      "Bandung"
    );
    expect(result.rows).toEqual([{ revenue: 500 }]);
  });
});

describe("dashboard API route hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PUT /api/dashboards/[id] verifies ownership and returns 404 for unauthorized dashboard", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce(null);

    const req = new Request("http://localhost/api/dashboards/99", {
      method: "PUT",
      body: JSON.stringify({ name: "Hijacked" }),
    });

    const res = await putDashboard(req as any, { params: Promise.resolve({ id: "99" }) });
    expect(res.status).toBe(404);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("PUT /api/dashboards/[id] wraps widget replacement in $transaction", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5, userId: 10, tenantId: 2 });
    mockTransaction.mockImplementationOnce(async (fn: any) =>
      fn({
        dashboardWidget: { deleteMany: mockWidgetDeleteMany },
        dashboard: { update: mockDashboardUpdate },
      })
    );
    mockWidgetDeleteMany.mockResolvedValueOnce({ count: 1 });
    mockDashboardUpdate.mockResolvedValueOnce({ id: 5, name: "Updated", widgets: [] });

    const req = new Request("http://localhost/api/dashboards/5", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        widgets: [{ type: "KPI", title: "Rev", config: { layer: "gold", table: "sales" } }],
      }),
    });

    const res = await putDashboard(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockWidgetDeleteMany).toHaveBeenCalledWith({ where: { dashboardId: 5 } });
    expect(mockDashboardUpdate).toHaveBeenCalledTimes(1);
  });

  it("PUT /api/dashboards/[id] ignores non-array widgets payload safely", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5, userId: 10, tenantId: 2 });
    mockTransaction.mockImplementationOnce(async (fn: any) =>
      fn({
        dashboardWidget: { deleteMany: mockWidgetDeleteMany },
        dashboard: { update: mockDashboardUpdate },
      })
    );
    mockDashboardUpdate.mockResolvedValueOnce({ id: 5, name: "Updated", widgets: [] });

    const req = new Request("http://localhost/api/dashboards/5", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        widgets: "not-an-array",
      }),
    });

    const res = await putDashboard(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    expect(mockWidgetDeleteMany).not.toHaveBeenCalled();
    expect(mockDashboardUpdate).toHaveBeenCalledTimes(1);
  });

  it("POST /api/dashboards/[id]/data rejects raw client SQL queries with 400", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });

    const req = new Request("http://localhost/api/dashboards/preview/data", {
      method: "POST",
      body: JSON.stringify({ query: "SELECT * FROM users" }),
    });

    const res = await postDashboardData(req as any, {
      params: Promise.resolve({ id: "preview" }),
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Raw SQL queries are not permitted");
    expect(mockQueryRawUnsafe).not.toHaveBeenCalled();
  });

  it("POST /api/dashboards/[id]/data supports batch parallel widget fetch", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5 });
    mockFindFirst.mockResolvedValue({ id: 1 });
    mockQueryRawUnsafe
      .mockResolvedValueOnce([{ revenue: BigInt(100) }])
      .mockResolvedValueOnce([{ name: "East", value: BigInt(50) }]);

    const req = new Request("http://localhost/api/dashboards/5/data", {
      method: "POST",
      body: JSON.stringify({
        widgets: [
          {
            id: 1,
            type: "KPI",
            config: { layer: "gold", table: "sales", kpiField: "revenue", aggregation: "SUM" },
          },
          {
            id: 2,
            type: "BAR",
            config: { layer: "gold", table: "sales", xField: "region", yField: "revenue" },
          },
        ],
      }),
    });

    const res = await postDashboardData(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.results["1"].rows).toEqual([{ revenue: 100 }]);
    expect(json.results["2"].rows).toEqual([{ name: "East", value: 50 }]);
  });

  it("POST /api/dashboards/[id]/data rejects batch requests exceeding 50 widgets with 400", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5 });

    const oversizedBatch = Array.from({ length: 51 }, (_, idx) => ({
      id: idx + 1,
      type: "KPI",
      config: { layer: "gold", table: "sales", kpiField: "revenue", aggregation: "SUM" },
    }));

    const req = new Request("http://localhost/api/dashboards/5/data", {
      method: "POST",
      body: JSON.stringify({ widgets: oversizedBatch }),
    });

    const res = await postDashboardData(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("max 50");
    expect(mockQueryRawUnsafe).not.toHaveBeenCalled();
  });

  it("export and public dashboard routes delegate SQL execution to executeSafeWidgetQuery", () => {
    const exportSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/api/dashboards/[id]/export/route.ts"),
      "utf-8"
    );
    const publicSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/api/public/dashboards/[token]/route.ts"),
      "utf-8"
    );

    expect(exportSrc).toContain("executeSafeWidgetQuery");
    expect(exportSrc).not.toContain("$queryRawUnsafe");
    expect(publicSrc).toContain("executeSafeWidgetQuery");
    expect(publicSrc).not.toContain("$queryRawUnsafe");
  });
});
