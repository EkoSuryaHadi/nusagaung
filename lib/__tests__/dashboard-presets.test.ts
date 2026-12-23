import { describe, it, expect } from "vitest";
import {
  BUILTIN_PRESETS,
  bindPresetToTable,
  instantiateSavedTemplate,
  sanitizeTemplateWidgets,
} from "@/lib/dashboard-presets";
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
  { name: "revenue", type: "numeric" },
  { name: "profit", type: "numeric" },
];

const NO_DATE_COLS: SchemaCol[] = [
  { name: "category", type: "text" },
  { name: "amount", type: "numeric" },
];

describe("dashboard-presets", () => {
  it("binds IoT Monitoring preset cleanly to IoT telemetry schema", () => {
    const iot = BUILTIN_PRESETS.find((p) => p.id === "preset-iot-monitoring")!;
    const res = bindPresetToTable(iot, IOT_COLS, "silver/iot_sensors", {
      domain: "IOT_TELEMETRY",
      timeSpanHours: 5,
    });
    expect(res.compatible).toBe(true);
    expect(res.missingSlots).toHaveLength(0);
    expect(res.boundSlots.time).toBe("recorded_at");
    expect(res.boundSlots.device).toBe("device_id");
    expect(res.boundSlots.metric1).toBe("temperature");

    const combo = res.widgets.find((w) => w.type === "COMBO");
    expect(combo).toBeDefined();
    expect(combo?.config.aggregation).toBe("AVG");
    expect(combo?.config.dateGranularity).toBe("minute");
    expect(combo?.config.dataSource).toBe("silver/iot_sensors");
  });

  it("marks IoT Monitoring preset incompatible when timestamp column is missing", () => {
    const iot = BUILTIN_PRESETS.find((p) => p.id === "preset-iot-monitoring")!;
    const res = bindPresetToTable(iot, NO_DATE_COLS, "gold/static_summary");
    expect(res.compatible).toBe(false);
    expect(res.missingSlots).toContain("kolom waktu");
  });

  it("binds Sales Executive preset cleanly to sales schema", () => {
    const sales = BUILTIN_PRESETS.find((p) => p.id === "preset-sales-executive")!;
    const res = bindPresetToTable(sales, SALES_COLS, "gold/sales");
    expect(res.compatible).toBe(true);
    expect(res.widgets.length).toBeGreaterThanOrEqual(5);
    const kpi = res.widgets.find((w) => w.type === "KPI" && w.config.kpiField === "revenue");
    expect(kpi?.config.aggregation).toBe("SUM");
    expect(kpi?.config.numberFormat).toBe("currency_idr");
  });

  it("strips dataSource and filters when sanitizing user-saved template", () => {
    const sanitized = sanitizeTemplateWidgets([
      {
        type: "BAR",
        title: "Omzet per Region",
        gridX: 0,
        gridY: 0,
        gridW: 6,
        gridH: 4,
        config: {
          dataSource: "gold/tenant_a_secret_sales",
          xField: "region",
          yField: "revenue",
          globalFilters: [{ field: "region", value: "Jakarta", operator: "eq" }],
        },
      },
    ]);
    expect(sanitized[0].slotConfig.dataSource).toBeUndefined();
    expect(sanitized[0].slotConfig.globalFilters).toBeUndefined();
    expect(sanitized[0].slotConfig.xField).toBe("region");

    const instantiated = instantiateSavedTemplate(sanitized, "gold/tenant_b_sales");
    expect(instantiated[0].config.dataSource).toBe("gold/tenant_b_sales");
  });
});
