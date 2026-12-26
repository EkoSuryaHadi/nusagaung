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
  pickAutoGranularity,
  validateSortDir,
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
      `SELECT * FROM (SELECT "date" as name, SUM("visits") as value FROM "silver"."metrics" GROUP BY "date" ORDER BY "date" DESC NULLS LAST LIMIT 200) latest ORDER BY name ASC`
    );

    const area = buildSafeWidgetSql("AREA", {
      layer: "silver",
      table: "metrics",
      xField: "date",
      yField: "visits",
      aggregation: "COUNT",
    });
    expect(area!.sql).toBe(
      `SELECT * FROM (SELECT "date" as name, COUNT(*) as value FROM "silver"."metrics" GROUP BY "date" ORDER BY "date" DESC NULLS LAST LIMIT 200) latest ORDER BY name ASC`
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

  it("validateSortDir strictly returns DESC or ASC", () => {
    expect(validateSortDir("DESC")).toBe("DESC");
    expect(validateSortDir("desc")).toBe("DESC");
    expect(validateSortDir("  desc  ")).toBe("DESC");
    expect(validateSortDir("ASC")).toBe("ASC");
    expect(validateSortDir("asc")).toBe("ASC");
    expect(validateSortDir(undefined)).toBe("ASC");
    expect(validateSortDir("DESC; DROP TABLE users")).toBe("ASC");
  });

  it("builds server-side ORDER BY for TABLE, BAR, LINE, and PIE", () => {
    const tableSorted = buildSafeWidgetSql("TABLE", {
      layer: "gold",
      table: "sales",
      sortField: "created_at",
      sortDir: "DESC",
      limit: 50,
    });
    expect(tableSorted!.sql).toBe(
      `SELECT * FROM "gold"."sales" ORDER BY "created_at" DESC LIMIT 50`
    );

    const barByValueAsc = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "category",
      yField: "amount",
      aggregation: "SUM",
      sortField: "value",
      sortDir: "ASC",
    });
    expect(barByValueAsc!.sql).toBe(
      `SELECT "category" as name, SUM("amount") as value FROM "gold"."sales" GROUP BY "category" ORDER BY value ASC LIMIT 200`
    );

    const barByNameDesc = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "category",
      yField: "amount",
      aggregation: "SUM",
      sortField: "name",
      sortDir: "DESC",
    });
    expect(barByNameDesc!.sql).toBe(
      `SELECT "category" as name, SUM("amount") as value FROM "gold"."sales" GROUP BY "category" ORDER BY "category" DESC LIMIT 200`
    );

    const barMultiByCol = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "month",
      yFields: ["revenue", "profit"],
      aggregation: "SUM",
      sortField: "profit",
      sortDir: "DESC",
    });
    expect(barMultiByCol!.sql).toBe(
      `SELECT "month" as name, SUM("revenue") as "revenue", SUM("profit") as "profit" FROM "gold"."sales" GROUP BY "month" ORDER BY "profit" DESC LIMIT 200`
    );

    const barMultiByValue = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "month",
      yFields: ["revenue", "profit"],
      aggregation: "SUM",
      sortField: "value",
      sortDir: "DESC",
    });
    expect(barMultiByValue!.sql).toBe(
      `SELECT "month" as name, SUM("revenue") as "revenue", SUM("profit") as "profit" FROM "gold"."sales" GROUP BY "month" ORDER BY "revenue" DESC LIMIT 200`
    );

    const barNonProjectedFallback = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "category",
      yField: "amount",
      aggregation: "SUM",
      sortField: "unselected_col",
      sortDir: "DESC",
    });
    expect(barNonProjectedFallback!.sql).toBe(
      `SELECT "category" as name, SUM("amount") as value FROM "gold"."sales" GROUP BY "category" ORDER BY "category" DESC LIMIT 200`
    );

    const lineByValue = buildSafeWidgetSql("LINE", {
      layer: "silver",
      table: "metrics",
      xField: "date",
      yField: "visits",
      aggregation: "SUM",
      sortField: "value",
      sortDir: "DESC",
    });
    expect(lineByValue!.sql).toBe(
      `SELECT "date" as name, SUM("visits") as value FROM "silver"."metrics" GROUP BY "date" ORDER BY value DESC LIMIT 200`
    );

    const pieByName = buildSafeWidgetSql("PIE", {
      layer: "gold",
      table: "sales",
      xField: "region",
      yField: "revenue",
      aggregation: "SUM",
      sortField: "name",
      sortDir: "ASC",
    });
    expect(pieByName!.sql).toBe(
      `SELECT "region" as name, SUM("revenue") as value FROM "gold"."sales" GROUP BY "region" ORDER BY "region" ASC LIMIT 50`
    );
  });

  it("rejects SQL injection attempts in sortField", () => {
    expect(() =>
      buildSafeWidgetSql("TABLE", {
        layer: "gold",
        table: "sales",
        sortField: 'amount"; DROP TABLE users;--',
      })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("BAR", {
        layer: "gold",
        table: "sales",
        xField: "category",
        yField: "amount",
        sortField: "1; DROP TABLE users",
      })
    ).toThrow(TypeError);

    expect(() =>
      buildSafeWidgetSql("PIE", {
        layer: "gold",
        table: "sales",
        xField: "region",
        yField: "revenue",
        sortField: 'region" DESC; --',
      })
    ).toThrow(TypeError);
  });

  it("combines widget filterField/filterValue ($1) and globalFilters ($2, $3) safely", () => {
    const plan = buildSafeWidgetSql("BAR", {
      layer: "gold",
      table: "sales",
      xField: "category",
      yField: "amount",
      aggregation: "SUM",
      filterField: "status",
      filterValue: "PAID",
      globalFilters: [
        { field: "region", value: "Jakarta" },
        { field: "", value: "ignored" },
        { field: "channel", value: "" },
        { field: "year", value: "2026" },
      ],
    });
    expect(plan!.sql).toBe(
      `SELECT "category" as name, SUM("amount") as value FROM "gold"."sales" WHERE CAST("status" AS TEXT) = $1 AND CAST("region" AS TEXT) = $2 AND CAST("year" AS TEXT) = $3 GROUP BY "category" ORDER BY value DESC LIMIT 200`
    );
    expect(plan!.params).toEqual(["PAID", "Jakarta", "2026"]);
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

  it("silently skips globalFilters whose column is not in tableMeta.schema while applying matching ones", async () => {
    mockFindFirst.mockResolvedValueOnce({
      id: 1,
      schema: JSON.stringify([
        { name: "region", type: "text" },
        { name: "revenue", type: "numeric" },
      ]),
    });
    mockQueryRawUnsafe.mockResolvedValueOnce([{ revenue: BigInt(250) }]);

    const result = await executeSafeWidgetQuery(
      "KPI",
      {
        layer: "gold",
        table: "sales",
        kpiField: "revenue",
        aggregation: "SUM",
        globalFilters: [
          { field: "region", value: "Surabaya" },
          { field: "nonexistent_col", value: "foo" },
        ],
      },
      { tenantId: 7, verifyTenantTable: true }
    );

    expect(mockQueryRawUnsafe).toHaveBeenCalledWith(
      `SELECT SUM("revenue") as "revenue" FROM "gold"."sales" WHERE CAST("region" AS TEXT) = $1`,
      "Surabaya"
    );
    expect(result.rows).toEqual([{ revenue: 250 }]);
  });
});

describe("dashboard-query: chart point limit", () => {
  const cfg = { layer: "silver", table: "metrics", xField: "date", yField: "visits", aggregation: "SUM" };
  const points = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, value: i }));

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reports how many points were cut, and that a timeline keeps its latest ones", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce(points(200)).mockResolvedValueOnce([{ total: BigInt(1540) }]);
    const { truncation } = await executeSafeWidgetQuery("LINE", cfg);
    expect(truncation).toEqual({ shown: 200, total: 1540, keeps: "latest" });
  });

  it("reports nothing when exactly all points fit, and skips the count below the limit", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce(points(200)).mockResolvedValueOnce([{ total: BigInt(200) }]);
    expect((await executeSafeWidgetQuery("LINE", cfg)).truncation).toBeUndefined();

    mockQueryRawUnsafe.mockReset().mockResolvedValueOnce(points(199));
    expect((await executeSafeWidgetQuery("LINE", cfg)).truncation).toBeUndefined();
    expect(mockQueryRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it("does not report a limit the author chose", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce(points(10));
    expect((await executeSafeWidgetQuery("BAR", { ...cfg, limit: 10 })).truncation).toBeUndefined();
    expect(mockQueryRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it("keeps the chart when counting fails", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce(points(200)).mockRejectedValueOnce(new Error("timeout"));
    const result = await executeSafeWidgetQuery("LINE", cfg);
    expect(result.rows).toHaveLength(200);
    expect(result.truncation).toBeUndefined();
  });
});

describe("dashboard-query: category pages", () => {
  const cfg = { layer: "silver", table: "sales", xField: "customer", yField: "total", aggregation: "SUM" };
  const points = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, value: i }));
  const sql = (type: string, extra: object) => buildSafeWidgetSql(type, { ...cfg, ...extra })!.sql;

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reads one page in a stable order", () => {
    expect(sql("BAR", { page: { number: 3, size: 50 } })).toMatch(/ORDER BY value DESC, name ASC LIMIT 50 OFFSET 100$/);
    expect(sql("BAR", { page: { number: 1 } })).toMatch(/LIMIT 20 OFFSET 0$/);
    expect(sql("BAR", { limit: 15, page: { number: 2 } })).toMatch(/LIMIT 15 OFFSET 15$/);
  });

  it("never lets the request put anything but bounded numbers in the query", () => {
    const page = { number: "1; DROP TABLE x", size: 9999 } as never;
    expect(sql("BAR", { page })).toMatch(/LIMIT 100 OFFSET 0$/);
    expect(sql("BAR", { page: { number: -4, size: 0 } })).toMatch(/LIMIT 1 OFFSET 0$/);
  });

  it("leaves time charts, pies and requests without a page alone", () => {
    expect(sql("BAR", { dateGranularity: "month", page: { number: 2 } })).not.toContain("OFFSET");
    expect(sql("LINE", { page: { number: 2 } })).not.toContain("OFFSET");
    expect(sql("PIE", { page: { number: 2 } })).not.toContain("OFFSET");
    expect(sql("BAR", {})).toMatch(/LIMIT 200$/);
  });

  it("reports the total, counting only when the page is full", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce(points(20)).mockResolvedValueOnce([{ total: BigInt(240) }]);
    expect((await executeSafeWidgetQuery("BAR", { ...cfg, page: { number: 1 } })).paging).toEqual({
      number: 1, size: 20, defaultSize: 20, total: 240,
    });

    mockQueryRawUnsafe.mockReset().mockResolvedValueOnce(points(5));
    expect((await executeSafeWidgetQuery("BAR", { ...cfg, page: { number: 3 } })).paging?.total).toBe(45);
    expect(mockQueryRawUnsafe).toHaveBeenCalledTimes(1);
  });

  it("returns to the first page when the data shrank below the requested one", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce([]).mockResolvedValueOnce(points(8));
    const result = await executeSafeWidgetQuery("BAR", { ...cfg, page: { number: 9 } });
    expect(result.rows).toHaveLength(8);
    expect(result.paging).toMatchObject({ number: 1, total: 8 });
  });
});

describe("dashboard-query: automatic time grouping", () => {
  const cfg = {
    layer: "silver", table: "metrics", xField: "date", yField: "visits", aggregation: "SUM",
    dateGranularity: "auto" as const,
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("picks a grouping from the span", () => {
    expect(pickAutoGranularity(2, false)).toBe("minute");
    expect(pickAutoGranularity(48, false)).toBe("hour");
    expect(pickAutoGranularity(48, true)).toBe("day");
    expect(pickAutoGranularity(24 * 90, true)).toBe("day");
    expect(pickAutoGranularity(24 * 365, false)).toBe("month");
    expect(pickAutoGranularity(24 * 365 * 20, true)).toBe("quarter");
    expect(pickAutoGranularity(24 * 365 * 60, true)).toBe("year");
  });

  it("measures the span inside the active date range", async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce([{ hours: 24 * 365, date_only: true }]).mockResolvedValueOnce([]);
    const { sql } = await executeSafeWidgetQuery("LINE", {
      ...cfg,
      dateRange: { field: "date", preset: "custom", from: "2025-01-01", to: "2025-12-31" },
    });
    expect(mockQueryRawUnsafe.mock.calls[0].slice(1)).toEqual(["2025-01-01 00:00:00", "2025-12-31 23:59:59"]);
    expect(sql).toContain("DATE_TRUNC('month'");
  });

  it("falls back to plain values when the column is not a date", async () => {
    mockQueryRawUnsafe
      .mockRejectedValueOnce(new Error("cannot cast type integer to timestamp"))
      .mockResolvedValueOnce([]);
    const { sql } = await executeSafeWidgetQuery("LINE", cfg);
    expect(sql).not.toContain("DATE_TRUNC");
  });
});

describe("dashboard-query: date range across tables", () => {
  it("skips the range for a table without that column", async () => {
    vi.resetAllMocks();
    mockFindFirst.mockResolvedValueOnce({ id: 1, schema: JSON.stringify([{ name: "stock", type: "int" }]) });
    mockQueryRawUnsafe.mockResolvedValueOnce([{ stock: 5 }]);
    const { sql } = await executeSafeWidgetQuery("KPI", {
      layer: "gold", table: "inventory", kpiField: "stock", aggregation: "SUM",
      dateRange: { field: "order_date", preset: "custom", from: "2025-01-01" },
    });
    expect(sql).not.toContain("WHERE");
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

  it("POST /api/dashboards/[id]/data forwards top-level globalFilters to batch widgets", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5 });
    mockFindFirst
      .mockResolvedValueOnce({
        id: 1,
        schema: JSON.stringify([
          { name: "region", type: "text" },
          { name: "revenue", type: "numeric" },
        ]),
      })
      .mockResolvedValueOnce({
        id: 2,
        schema: JSON.stringify([
          { name: "category", type: "text" },
          { name: "count", type: "integer" },
        ]),
      });
    mockQueryRawUnsafe
      .mockResolvedValueOnce([{ revenue: BigInt(100) }])
      .mockResolvedValueOnce([{ name: "Tech", value: BigInt(12) }]);

    const req = new Request("http://localhost/api/dashboards/5/data", {
      method: "POST",
      body: JSON.stringify({
        globalFilters: [{ field: "region", value: "Jakarta" }],
        widgets: [
          {
            id: 1,
            type: "KPI",
            config: { layer: "gold", table: "sales", kpiField: "revenue", aggregation: "SUM" },
          },
          {
            id: 2,
            type: "BAR",
            config: { layer: "gold", table: "inventory", xField: "category", aggregation: "COUNT" },
          },
        ],
      }),
    });

    const res = await postDashboardData(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.results["1"].rows).toEqual([{ revenue: 100 }]);
    expect(json.results["2"].rows).toEqual([{ name: "Tech", value: 12 }]);

    // First widget has 'region' in schema -> filter applied
    expect(mockQueryRawUnsafe).toHaveBeenNthCalledWith(
      1,
      `SELECT SUM("revenue") as "revenue" FROM "gold"."sales" WHERE CAST("region" AS TEXT) = $1`,
      "Jakarta"
    );
    // Second widget does NOT have 'region' in schema -> filter skipped
    expect(mockQueryRawUnsafe).toHaveBeenNthCalledWith(
      2,
      `SELECT "category" as name, COUNT(*) as value FROM "gold"."inventory" GROUP BY "category" ORDER BY value DESC LIMIT 200`
    );
  });

  it("PUT /api/dashboards/[id] persists widget refreshInterval", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5, userId: 10, tenantId: 2 });
    mockTransaction.mockImplementationOnce(async (fn: any) =>
      fn({
        dashboardWidget: { deleteMany: mockWidgetDeleteMany },
        dashboard: { update: mockDashboardUpdate },
      })
    );
    mockWidgetDeleteMany.mockResolvedValueOnce({ count: 2 });
    mockDashboardUpdate.mockResolvedValueOnce({ id: 5, name: "Updated", widgets: [] });

    const req = new Request("http://localhost/api/dashboards/5", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        widgets: [
          {
            type: "KPI",
            title: "Live Rev",
            config: { layer: "gold", table: "sales" },
            refreshInterval: 30.8,
          },
          {
            type: "TABLE",
            title: "Manual Table",
            config: { layer: "gold", table: "sales" },
            refreshInterval: 0,
          },
        ],
      }),
    });

    const res = await putDashboard(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    expect(mockDashboardUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          widgets: {
            create: [
              expect.objectContaining({ title: "Live Rev", refreshInterval: 30 }),
              expect.objectContaining({ title: "Manual Table", refreshInterval: null }),
            ],
          },
        }),
      })
    );
  });

  it("POST /api/dashboards/[id]/data caps >10 globalFilters embedded in widget.config even without top-level globalFilters", async () => {
    mockGetSession.mockResolvedValueOnce({ userId: 10, tenantId: 2 });
    mockDashboardFindFirst.mockResolvedValueOnce({ id: 5 });

    const embeddedFilters = Array.from({ length: 12 }, (_, idx) => ({
      field: `col_${idx + 1}`,
      value: `val_${idx + 1}`,
    }));
    const schemaCols = [
      { name: "revenue", type: "numeric" },
      ...embeddedFilters.map((f) => ({ name: f.field, type: "text" })),
    ];

    mockFindFirst.mockResolvedValueOnce({
      id: 1,
      schema: JSON.stringify(schemaCols),
    });
    mockQueryRawUnsafe.mockResolvedValueOnce([{ revenue: BigInt(42) }]);

    const req = new Request("http://localhost/api/dashboards/5/data", {
      method: "POST",
      body: JSON.stringify({
        widgets: [
          {
            id: 1,
            type: "KPI",
            config: {
              layer: "gold",
              table: "sales",
              kpiField: "revenue",
              aggregation: "SUM",
              globalFilters: embeddedFilters,
            },
          },
        ],
      }),
    });

    const res = await postDashboardData(req as any, { params: Promise.resolve({ id: "5" }) });
    expect(res.status).toBe(200);
    expect(mockQueryRawUnsafe).toHaveBeenCalledTimes(1);

    const [sql, ...params] = mockQueryRawUnsafe.mock.calls[0];
    expect(params).toHaveLength(10);
    expect(params).toEqual(Array.from({ length: 10 }, (_, idx) => `val_${idx + 1}`));
    expect(sql).toContain(`CAST("col_10" AS TEXT) = $10`);
    expect(sql).not.toContain(`col_11`);
    expect(sql).not.toContain(`col_12`);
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
