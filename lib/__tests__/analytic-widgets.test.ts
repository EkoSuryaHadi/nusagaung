// @vitest-environment node
import { describe, it, expect } from "vitest";
import { buildSafeWidgetSql } from "@/lib/dashboard-query";
import {
  buildPivot,
  buildTreemap,
  parseBoxplot,
  buildWaterfall,
  fillHistogram,
  parseBucketEdges,
  summarizePeriods,
} from "@/lib/widget-shapes";

const source = { dataSource: "silver/bikes" };

describe("analytic widget SQL", () => {
  it("compares KPI periods over the latest 12 buckets", () => {
    const plan = buildSafeWidgetSql("KPI", {
      ...source,
      kpiField: "AgingDays",
      aggregation: "AVG",
      compareDateField: "PurchaseDate",
    });
    expect(plan!.sql).toContain(`DATE_TRUNC('month', CAST("PurchaseDate" AS TIMESTAMP))`);
    expect(plan!.sql).toContain(`AVG("AgingDays") as value`);
    expect(plan!.sql).toContain("ORDER BY 1 DESC NULLS LAST LIMIT 12");
  });

  it("bins a histogram with sorted numeric edges only", () => {
    const plan = buildSafeWidgetSql("HISTOGRAM", { ...source, xField: "AgingDays", bucketEdges: "60,30,x;DROP" });
    expect(plan!.sql).toContain(`<= 30 THEN 0 WHEN CAST("AgingDays" AS DOUBLE PRECISION) <= 60 THEN 1 ELSE 2`);
    expect(plan!.sql).not.toContain("DROP");
  });

  it("keeps original column names for pivot and scatter so PII masking applies", () => {
    const pivot = buildSafeWidgetSql("PIVOT", { ...source, xField: "Brand", columnField: "Status", aggregation: "COUNT" });
    expect(pivot!.sql).toContain(`SELECT "Brand", "Status", COUNT(*) as value`);
    const scatter = buildSafeWidgetSql("SCATTER", { ...source, xField: "Price", yField: "AgingDays" });
    expect(scatter!.sql).toBe(`SELECT "Price", "AgingDays" FROM "silver"."bikes" ORDER BY random() LIMIT 1000`);
  });

  it("builds waterfall steps from columns or categories", () => {
    const columns = buildSafeWidgetSql("WATERFALL", { ...source, yFields: ["Sale", "Cost"] });
    expect(columns!.sql).toBe(`SELECT SUM("Sale") as "Sale", SUM("Cost") as "Cost" FROM "silver"."bikes"`);
    const category = buildSafeWidgetSql("WATERFALL", { ...source, xField: "Brand", yField: "Margin" });
    expect(category!.sql).toContain(`GROUP BY "Brand"`);
  });

  it("returns no query while a widget is incomplete and rejects unsafe identifiers", () => {
    expect(buildSafeWidgetSql("HISTOGRAM", source)).toBeNull();
    expect(buildSafeWidgetSql("PIVOT", { ...source, xField: "Brand" })).toBeNull();
    expect(buildSafeWidgetSql("SCATTER", { ...source, xField: "Price" })).toBeNull();
    expect(buildSafeWidgetSql("WATERFALL", { ...source, yFields: ["Sale"] })).toBeNull();
    expect(buildSafeWidgetSql("PIVOT", { ...source, xField: "Brand", columnField: "Status", aggregation: "SUM" })).toBeNull();
    expect(() => buildSafeWidgetSql("SCATTER", { ...source, xField: 'a"; --', yField: "b" })).toThrow(TypeError);
  });
});

describe("analytic widget shaping", () => {
  it("fills empty histogram buckets", () => {
    expect(parseBucketEdges("")).toEqual([30, 60, 90]);
    expect(fillHistogram([{ bucket: 0, value: 5 }, { bucket: 3, value: 2 }]).map((b) => b.value)).toEqual([5, 0, 0, 2]);
  });

  it("computes the change against the previous period", () => {
    const s = summarizePeriods([{ period: "2025-01", value: 20 }, { period: "2025-02", value: 25 }]);
    expect(s!.deltaPct).toBe(25);
    expect(summarizePeriods([{ period: "2025-01", value: 20 }])!.deltaPct).toBeNull();
  });

  it("builds a pivot matrix and a waterfall that crosses zero", () => {
    const pivot = buildPivot([{ b: "H", s: "Sold", value: 3 }, { b: "Y", s: "Stock", value: 1 }], "b", "s");
    expect(pivot.rowKeys).toEqual(["H", "Y"]);
    expect([pivot.min, pivot.max]).toEqual([1, 3]);
    const steps = buildWaterfall([{ name: "a", delta: 10 }, { name: "b", delta: -15 }]);
    expect(steps.map((s) => s.range)).toEqual([[0, 10], [-5, 10], [-5, 0]]);
  });
});

describe("treemap", () => {
  it("aggregates in SQL and folds the long tail into Lainnya", () => {
    const plan = buildSafeWidgetSql("TREEMAP", { ...source, xField: "Brand", columnField: "Model", aggregation: "COUNT" });
    expect(plan!.sql).toContain(`GROUP BY "Brand", "Model"`);
    expect(plan!.sql).toContain("WHEN rn <= 100");
    expect(plan!.sql).toContain("'Lainnya'");
    expect(buildSafeWidgetSql("TREEMAP", { ...source, xField: "Brand", aggregation: "SUM" })).toBeNull();
  });

  it("nests sub-categories under one colour per category", () => {
    const rows = [
      { Brand: "Honda", Model: "Beat", value: 3 },
      { Brand: "Honda", Model: "Vario", value: 2 },
      { Brand: "Yamaha", Model: "Lexi", value: 0 },
    ];
    expect(buildTreemap(rows, "Brand", "Model", ["#000"])).toEqual([
      { name: "Honda", children: [
        { name: "Honda · Beat", value: 3, fill: "#000" },
        { name: "Honda · Vario", value: 2, fill: "#000" },
      ] },
    ]);
  });
});

describe("boxplot", () => {
  it("computes quartiles in SQL and needs both columns", () => {
    const plan = buildSafeWidgetSql("BOXPLOT", { ...source, xField: "Brand", yField: "AgingDays" });
    expect(plan!.sql).toContain("PERCENTILE_CONT(0.5)");
    expect(plan!.sql).toContain(`s.c as "Brand"`);
    expect(buildSafeWidgetSql("BOXPLOT", { ...source, xField: "Brand" })).toBeNull();
    expect(() => buildSafeWidgetSql("BOXPLOT", { ...source, xField: 'a"; --', yField: "b" })).toThrow(TypeError);
  });

  it("shapes rows and drops incomplete groups", () => {
    const rows = [
      { Brand: "Honda", total: 5, low: 1, q1: 2, median: 3, q3: 4, high: 5, outliers: 1 },
      { Brand: "Yamaha", total: 0, low: null, q1: 2, median: 3, q3: 4, high: 5 },
    ];
    expect(parseBoxplot(rows, "Brand")).toEqual([{ name: "Honda", stats: [1, 2, 3, 4, 5], count: 5, outliers: 1 }]);
  });
});

describe("unique counts", () => {
  const source = { layer: "silver", table: "bikes", aggregation: "COUNT_DISTINCT" };
  const expr = `NULLIF(TRIM(CAST("Brand" AS TEXT)), '') COLLATE "C" as v`;

  it("counts different values for KPI and grouped charts", () => {
    expect(buildSafeWidgetSql("KPI", { ...source, kpiField: "Brand" })!.sql).toContain(
      `SELECT COUNT(v) as "count" FROM (SELECT ${expr}`
    );
    expect(buildSafeWidgetSql("BAR", { ...source, xField: "Status", yField: "Brand" })!.sql).toContain(
      `SELECT "Status" as name, ${expr}`
    );
    expect(buildSafeWidgetSql("PIE", { ...source, xField: "Status", yFields: ["Brand"] })!.sql).toContain("LIMIT 50");
    expect(
      buildSafeWidgetSql("KPI", { ...source, kpiField: "Brand", compareDateField: "PurchaseDate" })!.sql
    ).toContain(`as period, ${expr}`);
  });

  it("waits for a column and rejects unsafe names", () => {
    expect(buildSafeWidgetSql("KPI", { ...source })).toBeNull();
    expect(buildSafeWidgetSql("BAR", { ...source, xField: "Status" })).toBeNull();
    expect(() => buildSafeWidgetSql("BAR", { ...source, xField: "Status", yField: 'a"; DROP' })).toThrow();
  });
});
