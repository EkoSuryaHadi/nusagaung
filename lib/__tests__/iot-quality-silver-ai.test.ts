import { describe, it, expect } from "vitest";
import { computeQualityReportFromRows, type SchemaColumn } from "@/lib/data-quality";
import { deriveSilverTableName, splitCleanAndDirtyRows } from "@/lib/silver-promoter";
import {
  buildHeuristicDashboard,
  recommendWidgetsForSource,
} from "@/lib/ai-dashboard-generator";
import { validateDateGranularity } from "@/lib/dashboard-query";

const IOT_COLUMNS: SchemaColumn[] = [
  { name: "device_id", type: "text" },
  { name: "timestamp", type: "timestamp" },
  { name: "temperature", type: "double precision" },
  { name: "humidity", type: "double precision" },
  { name: "status", type: "text" },
];

describe("Paket A: Bronze Auto-Quality Profiler (IoT)", () => {
  it("classifies clean IoT telemetry as CLEAN with score >= 95", () => {
    const rows = [
      { device_id: "DEV-01", timestamp: "2026-12-15T08:00:00Z", temperature: 26.4, humidity: 61, status: "NORMAL" },
      { device_id: "DEV-01", timestamp: "2026-12-15T08:05:00Z", temperature: 26.8, humidity: 60, status: "NORMAL" },
      { device_id: "DEV-02", timestamp: "2026-12-15T08:00:00Z", temperature: 28.1, humidity: 58, status: "NORMAL" },
      { device_id: "DEV-02", timestamp: "2026-12-15T08:05:00Z", temperature: 28.3, humidity: 57, status: "WARNING" },
    ];
    const report = computeQualityReportFromRows(IOT_COLUMNS, rows, rows.length, Date.UTC(2026, 11, 15, 10, 0));
    expect(report.domain).toBe("IOT_TELEMETRY");
    expect(report.status).toBe("CLEAN");
    expect(report.score).toBeGreaterThanOrEqual(95);
    expect(report.dirtyRowsEstimate).toBe(0);
    expect(report.issues).toHaveLength(0);
  });

  it("detects IoT sensor glitches, duplicates, null keys, corruption, and 1970 timestamps", () => {
    const rows = [
      { device_id: "DEV-01", timestamp: "2026-12-15T08:00:00Z", temperature: 25.5, humidity: 60, status: "NORMAL" },
      { device_id: "DEV-01", timestamp: "2026-12-15T08:00:00Z", temperature: 25.5, humidity: 60, status: "NORMAL" }, // duplicate
      { device_id: "DEV-02", timestamp: "2026-12-15T08:05:00Z", temperature: -999, humidity: 150, status: "ERROR" }, // out of range
      { device_id: null, timestamp: "2026-12-15T08:10:00Z", temperature: "ERR", humidity: 55, status: "NORMAL" }, // null key + corruption
      { device_id: "DEV-03", timestamp: "1970-01-01T00:00:00Z", temperature: 27.0, humidity: 50, status: "NORMAL" }, // invalid ts
    ];
    const report = computeQualityReportFromRows(IOT_COLUMNS, rows, rows.length, Date.UTC(2026, 11, 15, 10, 0));
    expect(report.domain).toBe("IOT_TELEMETRY");
    expect(report.status).not.toBe("CLEAN");
    expect(report.dirtyRowsEstimate).toBe(4);
    expect(report.cleanRowsEstimate).toBe(1);
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain("DUPLICATE_KEY");
    expect(codes).toContain("OUT_OF_RANGE");
    expect(codes).toContain("NULL_VALUES");
    expect(codes).toContain("TYPE_CORRUPTION");
    expect(codes).toContain("INVALID_TIMESTAMP");
  });
});

describe("Paket B: Bronze -> Silver Row-Level Quarantine Split", () => {
  it("derives clean silver table names from bronze prefixes", () => {
    expect(deriveSilverTableName("bronze_db_iot_sensors")).toBe("silver_iot_sensors");
    expect(deriveSilverTableName("raw_telemetry")).toBe("silver_telemetry");
  });

  it("routes clean rows to Silver and dirty IoT rows to Quarantine with reasons", () => {
    const rows = [
      { device_id: "DEV-01", timestamp: "2026-12-15T08:00:00Z", temperature: 25.5, humidity: 60, status: " NORMAL " },
      { device_id: "DEV-01", timestamp: "2026-12-15T08:00:00Z", temperature: 25.5, humidity: 60, status: "NORMAL" },
      { device_id: "DEV-02", timestamp: "2026-12-15T08:05:00Z", temperature: -999, humidity: 60, status: "NORMAL" },
      { device_id: "DEV-03", timestamp: "1970-01-01T00:00:00Z", temperature: 26.0, humidity: 58, status: "NORMAL" },
      { device_id: "DEV-04", timestamp: "2026-12-15T08:10:00Z", temperature: 27.2, humidity: 62, status: "NORMAL" },
    ];
    const split = splitCleanAndDirtyRows(IOT_COLUMNS, rows, {
      nowMs: Date.UTC(2026, 11, 15, 10, 0),
    });
    expect(split.cleanRows).toHaveLength(2);
    expect(split.cleanRows[0].status).toBe("NORMAL"); // trimmed
    expect(split.quarantinedRows).toHaveLength(3);
    expect(split.reasonCounts["DUPLICATE_KEY"]).toBe(1);
    expect(split.reasonCounts["OUT_OF_RANGE:temperature"]).toBe(1);
    expect(split.reasonCounts["INVALID_TIMESTAMP:timestamp"]).toBe(1);
  });
});

describe("Paket C: IoT-Aware AI Visual Advisor & Granularity", () => {
  it("validates minute and hour date granularities for IoT", () => {
    expect(validateDateGranularity("minute")).toBe("minute");
    expect(validateDateGranularity("hour")).toBe("hour");
  });

  it("recommends AVG (not SUM), GAUGE, and minute/hour granularity for IoT tables", () => {
    const result = recommendWidgetsForSource(
      "silver/silver_iot_sensors",
      "IoT Sensors",
      IOT_COLUMNS,
      { timeSpanHours: 4 }
    );
    expect(result.domain).toBe("IOT_TELEMETRY");
    const trend = result.recommendations.find((r) => r.category === "trend");
    const gauge = result.recommendations.find((r) => r.category === "threshold");
    const kpi = result.recommendations.find((r) => r.category === "kpi");

    expect(trend?.widget.type).toBe("COMBO");
    expect(trend?.widget.config.aggregation).toBe("AVG");
    expect(trend?.widget.config.dateGranularity).toBe("minute");
    expect(gauge?.widget.type).toBe("GAUGE");
    expect(kpi?.widget.config.aggregation).toBe("AVG");
  });

  it("keeps SUM & currency_idr for business transaction tables", () => {
    const salesCols: SchemaColumn[] = [
      { name: "order_date", type: "date" },
      { name: "region", type: "text" },
      { name: "revenue", type: "numeric" },
    ];
    const dash = buildHeuristicDashboard("gold/sales", "Sales", salesCols, "Monitor omzet");
    const kpi = dash.widgets.find((w) => w.type === "KPI" && w.config.kpiField === "revenue");
    expect(kpi?.config.aggregation).toBe("SUM");
    expect(kpi?.config.numberFormat).toBe("currency_idr");
  });
});
