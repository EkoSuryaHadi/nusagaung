import { describe, it, expect } from "vitest";
import { parsePromptIntent, describeIntent } from "@/lib/ai-prompt-parser";
import type { SchemaCol } from "@/lib/ai-column-match";

const SALES_COLS: SchemaCol[] = [
  { name: "order_date", type: "date" },
  { name: "region", type: "text" },
  { name: "product", type: "text" },
  { name: "revenue", type: "numeric" },
  { name: "profit", type: "numeric" },
  { name: "qty", type: "integer" },
];

const IOT_COLS: SchemaCol[] = [
  { name: "device_id", type: "text" },
  { name: "recorded_at", type: "timestamp" },
  { name: "temperature", type: "double precision" },
  { name: "humidity", type: "double precision" },
  { name: "status", type: "text" },
];

describe("parsePromptIntent", () => {
  it("returns isEmpty for empty prompt", () => {
    const intent = parsePromptIntent("   ", { columns: SALES_COLS });
    expect(intent.isEmpty).toBe(true);
    expect(intent.requests).toHaveLength(0);
  });

  it("parses Indonesian sales prompt with metric, groupBy, granularity, and topN", () => {
    const intent = parsePromptIntent(
      "tampilkan omzet per region bulanan dan top 5 produk berdasarkan laba",
      { columns: SALES_COLS, now: new Date("2026-12-19T00:00:00Z") }
    );
    expect(intent.isEmpty).toBe(false);
    expect(intent.requests.length).toBeGreaterThanOrEqual(2);

    const reqRegion = intent.requests.find((r) => r.groupBy === "region");
    expect(reqRegion).toBeDefined();
    expect(reqRegion?.metrics).toContain("revenue");
    expect(reqRegion?.granularity).toBe("month");

    const reqProd = intent.requests.find((r) => r.groupBy === "product");
    expect(reqProd).toBeDefined();
    expect(reqProd?.topN).toBe(5);
    expect(reqProd?.sortDir).toBe("DESC");
    expect(reqProd?.metrics).toContain("profit");

    expect(describeIntent(intent).length).toBeGreaterThan(0);
  });

  it("parses date range presets and numeric threshold filters on IoT telemetry", () => {
    const intent = parsePromptIntent(
      "rata-rata suhu per jam 7 hari terakhir dengan suhu di atas 30, tanpa tabel",
      { columns: IOT_COLS, now: new Date("2026-12-19T00:00:00Z") }
    );
    expect(intent.dateRange?.preset).toBe("7d");
    expect(intent.filters).toContainEqual({
      field: "temperature",
      value: "30",
      operator: "gt",
    });
    expect(intent.exclude).toContain("TABLE");

    const req = intent.requests[0];
    expect(req.aggregation).toBe("AVG");
    expect(req.granularity).toBe("hour");
    expect(req.metrics).toContain("temperature");
  });

  it("detects category filters using known sampleValues including negation", () => {
    const intent = parsePromptIntent("omzet per produk di Jakarta kecuali Surabaya", {
      columns: [...SALES_COLS, { name: "city", type: "text" }],
      sampleValues: { city: ["Jakarta", "Surabaya", "Bandung"] },
    });
    expect(intent.filters).toContainEqual({ field: "city", value: "Jakarta", operator: "eq" });
    expect(intent.filters).toContainEqual({ field: "city", value: "Surabaya", operator: "neq" });
  });

  it("does not hallucinate unknown columns", () => {
    const intent = parsePromptIntent("tampilkan per planetarium", {
      columns: SALES_COLS,
    });
    expect(intent.requests.every((r) => r.groupBy !== "planetarium")).toBe(true);
    expect(intent.unmatched.some((u) => u.includes("planetarium"))).toBe(true);
  });
});
