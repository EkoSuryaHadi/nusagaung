import { describe, it, expect } from "vitest";
import { validateAndRepairWidgets, MIN_VALID_AI_WIDGETS } from "@/lib/ai-widget-validator";
import { hasOverlap } from "@/lib/dashboard-layout";
import type { SchemaCol } from "@/lib/ai-column-match";

const IOT_COLS: SchemaCol[] = [
  { name: "device_id", type: "text" },
  { name: "recorded_at", type: "timestamp" },
  { name: "temperature", type: "double precision" },
  { name: "humidity", type: "double precision" },
  { name: "status", type: "text" },
];

const SALES_COLS: SchemaCol[] = [
  { name: "order_date", type: "date" },
  { name: "region", type: "text" },
  { name: "product", type: "text" },
  { name: "revenue", type: "numeric" },
  { name: "qty", type: "integer" },
];

describe("validateAndRepairWidgets", () => {
  it("repairs unknown type aliases, case-mismatched columns, and forces dataSource", () => {
    const res = validateAndRepairWidgets(
      [
        {
          type: "donut",
          title: "Status Proporsi",
          gridX: 0,
          gridY: 0,
          gridW: 6,
          gridH: 4,
          config: {
            dataSource: "gold/other_tenant_secret",
            xField: "STATUS",
            yField: "COUNT(*)",
          },
        },
        {
          type: "scorecard",
          title: "Suhu Rata-rata",
          gridX: 6,
          gridY: 0,
          gridW: 3,
          gridH: 2,
          config: {
            dataSource: "bronze/hack",
            kpiField: "Temperature",
            aggregation: "SUM", // should be repaired to AVG for continuous sensor
          },
        },
        {
          type: "time_series",
          title: "Tren Suhu",
          gridX: 0,
          gridY: 4,
          gridW: 12,
          gridH: 4,
          config: {
            xField: "recordedat", // normalized match to recorded_at
            yField: "temperatur", // fuzzy match to temperature
            aggregation: "AVERAGE",
            dateGranularity: "bogus",
          },
        },
      ],
      IOT_COLS,
      "silver/iot_telemetry",
      { timeSpanHours: 12 }
    );

    expect(res.widgets).toHaveLength(3);
    expect(res.dropped).toHaveLength(0);
    expect(res.repaired).toBeGreaterThanOrEqual(3);

    const [pie, kpi, line] = res.widgets;
    expect(pie.type).toBe("PIE");
    expect(pie.config.dataSource).toBe("silver/iot_telemetry");
    expect(pie.config.xField).toBe("status");

    expect(kpi.type).toBe("KPI");
    expect(kpi.config.dataSource).toBe("silver/iot_telemetry");
    expect(kpi.config.kpiField).toBe("temperature");
    expect(kpi.config.aggregation).toBe("AVG");

    expect(line.type).toBe("LINE");
    expect(line.config.xField).toBe("recorded_at");
    expect(line.config.yField).toBe("temperature");
    expect(line.config.aggregation).toBe("AVG");
    expect(line.config.dateGranularity).toBe("hour");
  });

  it("drops completely unknown widget types and non-object entries", () => {
    const res = validateAndRepairWidgets(
      [
        null,
        { type: "MAP_3D_GALAXY", title: "Invalid" },
        {
          type: "BAR",
          title: "Valid Bar",
          gridX: 0,
          gridY: 0,
          gridW: 6,
          gridH: 4,
          config: { xField: "region", yField: "revenue", aggregation: "SUM" },
        },
      ],
      SALES_COLS,
      "gold/sales"
    );

    expect(res.widgets).toHaveLength(1);
    expect(res.widgets.length).toBeLessThan(MIN_VALID_AI_WIDGETS);
    expect(res.dropped).toHaveLength(2);
  });

  it("de-overlaps colliding grid boxes and clamps to 12 columns", () => {
    const res = validateAndRepairWidgets(
      [
        {
          type: "KPI",
          title: "A",
          gridX: 10,
          gridY: 0,
          gridW: 6,
          gridH: 2,
          config: { kpiField: "revenue", aggregation: "SUM" },
        },
        {
          type: "KPI",
          title: "B",
          gridX: 0,
          gridY: 0,
          gridW: 6,
          gridH: 2,
          config: { kpiField: "qty", aggregation: "SUM" },
        },
        {
          type: "BAR",
          title: "C",
          gridX: 2,
          gridY: 0,
          gridW: 8,
          gridH: 4,
          config: { xField: "region", yField: "revenue", aggregation: "SUM" },
        },
      ],
      SALES_COLS,
      "gold/sales"
    );

    expect(res.widgets).toHaveLength(3);
    expect(hasOverlap(res.widgets)).toBe(false);
    for (const w of res.widgets) {
      expect(w.gridX).toBeGreaterThanOrEqual(0);
      expect(w.gridX + w.gridW).toBeLessThanOrEqual(12);
    }
  });

  it("downgrades COMBO with fewer than 2 metrics to LINE or BAR", () => {
    const res = validateAndRepairWidgets(
      [
        {
          type: "COMBO",
          title: "Single Metric Combo",
          gridX: 0,
          gridY: 0,
          gridW: 8,
          gridH: 4,
          config: { xField: "order_date", yFields: ["revenue"], aggregation: "SUM" },
        },
      ],
      SALES_COLS,
      "gold/sales"
    );

    expect(res.widgets[0].type).toBe("LINE");
    expect(res.warnings.some((w) => w.includes("COMBO"))).toBe(true);
  });

  it("caps output at maxWidgets (default 8)", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      type: "KPI",
      title: `K${i}`,
      gridX: 0,
      gridY: i * 2,
      gridW: 3,
      gridH: 2,
      config: { kpiField: "COUNT(*)", aggregation: "COUNT" },
    }));
    const res = validateAndRepairWidgets(many, SALES_COLS, "gold/sales");
    expect(res.widgets).toHaveLength(8);
    expect(res.dropped.length).toBeGreaterThanOrEqual(4);
  });
});
