import { describe, it, expect } from "vitest";
import { buildSafeWidgetSql } from "@/lib/dashboard-query";
import { validateColumnIdentifier, validateIdentifier } from "@/lib/queryGuard";
import { profileColumnsFromSampleRows } from "@/lib/ai-data-profile";
import {
  buildHeuristicDashboard,
  recommendWidgetsForSource,
} from "@/lib/ai-dashboard-generator";
import { validateAndRepairWidgets } from "@/lib/ai-widget-validator";
import { hasOverlap, packDashboardRows, packWidgetIntoGrid } from "@/lib/dashboard-layout";
import type { SchemaCol } from "@/lib/ai-column-match";

const BRONZE_DATABIKE_SCHEMA: SchemaCol[] = [
  { name: "RecordNo", type: "TEXT" },
  { name: "LicensePlate", type: "TEXT" },
  { name: "Brand", type: "TEXT" },
  { name: "Model", type: "TEXT" },
  { name: "Category", type: "TEXT" },
  { name: "Status", type: "TEXT" },
  { name: "Purchase Date", type: "TEXT" },
  { name: "PurchaseYear", type: "TEXT" },
  { name: "PurchaseMonth", type: "TEXT" },
  { name: "Sales Date", type: "TEXT" },
  { name: "SalesYear", type: "TEXT" },
  { name: "SalesMonth", type: "TEXT" },
  { name: "AgingDays", type: "TEXT" },
  { name: "DaysInInventory", type: "TEXT" },
  { name: "Unit Type", type: "TEXT" },
  { name: "No Chasis", type: "TEXT" },
  { name: "No Mesin", type: "TEXT" },
  { name: "type sold", type: "TEXT" },
  { name: "Aging Inventory", type: "TEXT" },
  { name: "Aging Inventory.1", type: "TEXT" },
];

const SILVER_DATABIKE_SCHEMA: SchemaCol[] = [
  { name: "RecordNo", type: "DECIMAL" },
  { name: "LicensePlate", type: "VARCHAR" },
  { name: "Brand", type: "VARCHAR" },
  { name: "Model", type: "VARCHAR" },
  { name: "Category", type: "VARCHAR" },
  { name: "Status", type: "VARCHAR" },
  { name: "Purchase_Date", type: "TIMESTAMP" },
  { name: "PurchaseYear", type: "INTEGER" },
  { name: "PurchaseMonth", type: "INTEGER" },
  { name: "Sales_Date", type: "TIMESTAMP" },
  { name: "SalesYear", type: "DECIMAL" },
  { name: "SalesMonth", type: "DECIMAL" },
  { name: "AgingDays", type: "DECIMAL" },
  { name: "DaysInInventory", type: "INTEGER" },
  { name: "Unit_Type", type: "VARCHAR" },
  { name: "No_Chasis", type: "VARCHAR" },
  { name: "No_Mesin", type: "VARCHAR" },
  { name: "_ingested_at", type: "TIMESTAMP" },
  { name: "_source_id", type: "INTEGER" },
];

describe("Databike real-world regression suite (AI recommendations, SQL spaces, 12-col packing)", () => {
  it("allows spaces, dots, and parentheses in column identifiers while keeping table identifiers strict", () => {
    expect(validateColumnIdentifier("Purchase Date")).toBe("Purchase Date");
    expect(validateColumnIdentifier("Sales Date")).toBe("Sales Date");
    expect(validateColumnIdentifier("Aging Inventory.1")).toBe("Aging Inventory.1");
    expect(() => validateColumnIdentifier('Sales Date"; DROP TABLE x;--')).toThrow(TypeError);
    expect(() => validateIdentifier("table with spaces")).toThrow(TypeError);

    const plan = buildSafeWidgetSql("LINE", {
      dataSource: "bronze/raw_databike_clean",
      xField: "Purchase Date",
      yField: "COUNT(*)",
      aggregation: "COUNT",
      dateGranularity: "month",
    });
    expect(plan).not.toBeNull();
    expect(plan!.sql).toContain(`"Purchase Date"`);
  });

  it("never treats Sales Date, SalesYear, PurchaseYear, RecordNo, LicensePlate, or _source_id as metrics or Bar/Pie dimensions", () => {
    const sampleRows = Array.from({ length: 24 }, (_, idx) => ({
      RecordNo: String(1000 + idx),
      LicensePlate: `B ${2000 + idx} XYZ`,
      Brand: ["Honda", "Yamaha", "Suzuki"][idx % 3],
      Model: ["Beat", "Vario", "NMax", "Aerox"][idx % 4],
      Category: ["Matic", "Sport"][idx % 2],
      Status: ["Sold", "In Stock"][idx % 2],
      "Purchase Date": `2025-0${(idx % 6) + 1}-10`,
      PurchaseYear: "2025",
      PurchaseMonth: String((idx % 6) + 1),
      "Sales Date": `2025-0${(idx % 6) + 2}-15`,
      SalesYear: "2025",
      SalesMonth: String((idx % 6) + 2),
      AgingDays: String(15 + (idx % 20)),
      DaysInInventory: String(12 + (idx % 15)),
      "Unit Type": "2W",
      "No Chasis": `MH1JF${90000 + idx}`,
      "No Mesin": `JF51E${80000 + idx}`,
      "type sold": "Retail",
      "Aging Inventory": String(14 + (idx % 10)),
      "Aging Inventory.1": "< 30 Days",
    }));

    const profile = profileColumnsFromSampleRows(BRONZE_DATABIKE_SCHEMA, sampleRows, 588);
    expect(profile.columnStats["Sales Date"].inferredKind).toBe("date");
    expect(profile.columnStats["Purchase Date"].inferredKind).toBe("date");
    expect(profile.columnStats["RecordNo"].inferredKind).toBe("id");
    expect(profile.columnStats["LicensePlate"].inferredKind).toBe("id");
    expect(profile.columnStats["SalesYear"].inferredKind).not.toBe("numeric");
    expect(profile.columnStats["AgingDays"].inferredKind).toBe("numeric");

    const recRes = recommendWidgetsForSource(
      "bronze/raw_databike_clean",
      "Raw Databike Clean",
      BRONZE_DATABIKE_SCHEMA,
      profile
    );

    const forbiddenMetrics = new Set([
      "Sales Date",
      "Purchase Date",
      "SalesYear",
      "PurchaseYear",
      "SalesMonth",
      "PurchaseMonth",
      "RecordNo",
      "LicensePlate",
      "No Chasis",
      "No Mesin",
    ]);

    for (const r of recRes.recommendations) {
      const cfg = r.widget.config;
      if (typeof cfg.kpiField === "string") {
        expect(forbiddenMetrics.has(cfg.kpiField)).toBe(false);
      }
      if (typeof cfg.yField === "string") {
        expect(forbiddenMetrics.has(cfg.yField)).toBe(false);
      }
      if (r.widget.type === "BAR" || r.widget.type === "PIE") {
        expect(cfg.xField).not.toBe("RecordNo");
        expect(cfg.xField).not.toBe("LicensePlate");
        expect(cfg.xField).not.toBe("No Chasis");
      }
      // Every generated widget must pass SQL builder validation cleanly!
      if (r.widget.type !== "TEXT") {
        expect(() => buildSafeWidgetSql(r.widget.type, cfg as any)).not.toThrow();
      }
    }

    // AgingDays KPI must use AVG, never SUM
    const agingKpi = recRes.recommendations.find(
      (r) => r.widget.type === "KPI" && r.widget.config.kpiField === "AgingDays"
    );
    expect(agingKpi?.widget.config.aggregation).toBe("AVG");
  });

  it("produces a clean, full-width 12-column dashboard on Silver Databike without ID/Year metrics", () => {
    const dash = buildHeuristicDashboard(
      "silver/raw_databike_clean_result",
      "Databike Clean Result",
      SILVER_DATABIKE_SCHEMA,
      ""
    );

    expect(dash.widgets.length).toBeGreaterThanOrEqual(5);
    expect(hasOverlap(dash.widgets)).toBe(false);

    // Every row in packed dashboard must sum to 12 columns
    const widthByRow = new Map<number, number>();
    for (const w of dash.widgets) {
      widthByRow.set(w.gridY, (widthByRow.get(w.gridY) || 0) + w.gridW);
      expect(w.config.kpiField).not.toBe("RecordNo");
      expect(w.config.kpiField).not.toBe("SalesYear");
      expect(w.config.kpiField).not.toBe("_source_id");
      expect(w.config.xField).not.toBe("RecordNo");
    }
    for (const rowWidth of widthByRow.values()) {
      expect(rowWidth).toBe(12);
    }
  });

  it("repairs hallucinated LLM widgets that pick RecordNo on BAR or SUM on SalesYear/Sales Date", () => {
    const validated = validateAndRepairWidgets(
      [
        {
          type: "KPI",
          title: "Bad Year KPI",
          gridX: 0,
          gridY: 0,
          gridW: 4,
          gridH: 2,
          config: { kpiField: "SalesYear", aggregation: "SUM" },
        },
        {
          type: "BAR",
          title: "Bad RecordNo Bar",
          gridX: 0,
          gridY: 2,
          gridW: 6,
          gridH: 4,
          config: { xField: "RecordNo", yField: "AgingDays", aggregation: "SUM" },
        },
        {
          type: "PIE",
          title: "Status Share",
          gridX: 6,
          gridY: 2,
          gridW: 6,
          gridH: 4,
          config: { xField: "Status", yField: "COUNT(*)", aggregation: "COUNT" },
        },
      ],
      SILVER_DATABIKE_SCHEMA,
      "silver/raw_databike_clean_result"
    );

    expect(validated.widgets).toHaveLength(3);
    const [kpi, bar] = validated.widgets;
    expect(kpi.config.kpiField).toBe("AgingDays");
    expect(kpi.config.aggregation).toBe("AVG");
    expect(bar.config.xField).not.toBe("RecordNo");
    expect(bar.config.aggregation).toBe("AVG");
  });

  it("packs incrementally added AI Advisor widgets side-by-side instead of vertical column-0 stacking", () => {
    const w1 = packWidgetIntoGrid([], { gridX: 0, gridY: 0, gridW: 7, gridH: 4 });
    const w2 = packWidgetIntoGrid([w1], { gridX: 0, gridY: 0, gridW: 5, gridH: 4 });
    expect(w1.gridX).toBe(0);
    expect(w1.gridY).toBe(0);
    expect(w2.gridX).toBe(7);
    expect(w2.gridY).toBe(0);

    const packed = packDashboardRows([
      { type: "KPI", gridX: 0, gridY: 0, gridW: 3, gridH: 2 },
      { type: "KPI", gridX: 0, gridY: 0, gridW: 3, gridH: 2 },
      { type: "KPI", gridX: 0, gridY: 0, gridW: 3, gridH: 2 },
      { type: "BAR", gridX: 0, gridY: 0, gridW: 7, gridH: 4 },
    ]);
    // 3 KPIs stretched evenly to 4+4+4 = 12, and single BAR stretched to 12
    expect(packed[0].gridW + packed[1].gridW + packed[2].gridW).toBe(12);
    expect(packed[3].gridW).toBe(12);
  });
});
