// @vitest-environment node
import { describe, it, expect } from "vitest";
import { validateAndRepairWidgets } from "@/lib/ai-widget-validator";
import { recommendWidgetsForSource } from "@/lib/ai-dashboard-generator";
import { describeAiHttpError } from "@/lib/ai-status";

const columns = [
  { name: "Brand", type: "TEXT" },
  { name: "Status", type: "TEXT" },
  { name: "AgingDays", type: "INTEGER" },
  { name: "PurchaseDate", type: "DATE" },
];
const run = (type: string, config: Record<string, unknown>) =>
  validateAndRepairWidgets([{ type, title: type, config }], columns, "silver/bikes").widgets[0];

describe("AI knows the analytic widgets", () => {
  it("accepts complete specs, keeping them as their own type", () => {
    expect(run("HISTOGRAM", { xField: "AgingDays", bucketEdges: "60,30" }).config.bucketEdges).toBe("30,60");
    expect(run("BOXPLOT", { xField: "Brand", yField: "AgingDays" }).type).toBe("BOXPLOT");
    expect(run("HEATMAP", { xField: "Brand", columnField: "Status", yField: "AgingDays", aggregation: "SUM" }).config.aggregation).toBe("AVG");
    expect(run("TREEMAP", { xField: "Brand", aggregation: "AVG", yField: "AgingDays" }).config.aggregation).toBe("COUNT");
    expect(run("KPI", { kpiField: "AgingDays", compareDateField: "PurchaseDate" }).config.comparePeriod).toBe("month");
  });

  it("drops incomplete specs instead of guessing", () => {
    expect(run("BOXPLOT", { xField: "Brand" })).toBeUndefined();
    expect(run("SCATTER", { xField: "Brand", yField: "AgingDays" })).toBeUndefined();
    expect(run("PIVOT", { xField: "Brand" })).toBeUndefined();
  });

  it("suggests spread and composition views without an AI key", () => {
    const types = recommendWidgetsForSource("silver/bikes", "Bikes", columns).recommendations.map((r) => r.widget.type);
    expect(types).toEqual(expect.arrayContaining(["HISTOGRAM", "BOXPLOT", "TREEMAP", "TABLE"]));
  });

  it("explains provider errors in plain words", () => {
    expect(describeAiHttpError(401)).toContain("AI_API_KEY");
  });
});

describe("AI answer bookkeeping", () => {
  it("reports which inputs survived, so metadata stays matched", () => {
    const box = { type: "BOXPLOT", title: "b", config: { xField: "Brand", yField: "AgingDays" } };
    const result = validateAndRepairWidgets(
      [{ type: "BOXPLOT", title: "x", config: {} }, box, { type: "TABLE", title: "t", config: {} }],
      columns,
      "silver/bikes"
    );
    expect(result.widgets.map((w) => w.type)).toEqual(["BOXPLOT", "TABLE"]);
    expect(result.sources).toEqual([1, 2]);
  });
});

describe("misleading AI widgets", () => {
  it("counts different values only when it knows the column", () => {
    expect(run("KPI", { kpiField: "Brand", aggregation: "COUNT_DISTINCT" }).config).toMatchObject({ kpiField: "Brand", aggregation: "COUNT_DISTINCT" });
    expect(run("BAR", { xField: "Status", yField: "Brand", aggregation: "COUNT_DISTINCT" }).config).toMatchObject({ yField: "Brand", aggregation: "COUNT_DISTINCT" });
    expect(run("KPI", { kpiField: "COUNT(*)", aggregation: "COUNT_DISTINCT" })).toBeUndefined();
    expect(run("TREEMAP", { xField: "Brand", aggregation: "COUNT_DISTINCT" })).toBeUndefined();
  });

  it("turns a category line into bars and a targetless gauge into a KPI", () => {
    expect(run("LINE", { xField: "Brand", aggregation: "COUNT" }).type).toBe("BAR");
    expect(run("LINE", { xField: "PurchaseDate", aggregation: "COUNT" }).type).toBe("LINE");
    expect(run("GAUGE", { kpiField: "COUNT(*)", aggregation: "COUNT" }).type).toBe("KPI");
  });
});
