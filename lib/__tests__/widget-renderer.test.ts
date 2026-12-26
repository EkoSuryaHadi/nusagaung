// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import {
  buildWidgetSeriesColors,
  formatKpiValue,
} from "@/components/dashboard/WidgetRenderer";

const FORBIDDEN_DARK_PATTERNS = [
  /#0F1117/i,
  /#161922/i,
  /#1E222D/i,
  /#1A1E29/i,
  /#0d0d0c/i,
  /#151412/i,
  /#141412/i,
  /#1c1a17/i,
  /#1a1917/i,
  /#222736/i,
  /rgba\(13,\s*13,\s*12/,
  /darkAlgorithm/,
  /theme="dark"/,
  /className="dark"/,
  /\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/,
];

const FORBIDDEN_LOW_CONTRAST_HEXES = [/#857F72/i, /#64748B/i, /#94A3B8/i];

describe("WidgetRenderer helpers: buildWidgetSeriesColors", () => {
  it("puts a valid custom hex first and preserves remaining palette without duplicates", () => {
    const custom = "#2563EB";
    const result = buildWidgetSeriesColors(custom);
    expect(result[0]).toBe(custom);
    expect(result.slice(1)).toEqual([...GAUNG_CHART_COLORS]);
  });

  it("deduplicates case-insensitively when custom hex is already in GAUNG_CHART_COLORS", () => {
    const existingLower = GAUNG_CHART_COLORS[2].toLowerCase();
    const result = buildWidgetSeriesColors(existingLower);
    expect(result[0]).toBe(existingLower);
    expect(result.length).toBe(GAUNG_CHART_COLORS.length);
    const lowerSet = new Set(result.map((c) => c.toLowerCase()));
    expect(lowerSet.size).toBe(result.length);
  });

  it("accepts 3-digit and 8-digit hex strings", () => {
    expect(buildWidgetSeriesColors("#0a5")[0]).toBe("#0a5");
    expect(buildWidgetSeriesColors("#0D5C46CC")[0]).toBe("#0D5C46CC");
  });

  it("falls back to GAUNG_CHART_COLORS for undefined, empty, or invalid color strings", () => {
    expect(buildWidgetSeriesColors(undefined)).toEqual([...GAUNG_CHART_COLORS]);
    expect(buildWidgetSeriesColors("")).toEqual([...GAUNG_CHART_COLORS]);
    expect(buildWidgetSeriesColors("emerald")).toEqual([...GAUNG_CHART_COLORS]);
    expect(buildWidgetSeriesColors("#12")).toEqual([...GAUNG_CHART_COLORS]);
    expect(buildWidgetSeriesColors("#123456789")).toEqual([...GAUNG_CHART_COLORS]);
    expect(buildWidgetSeriesColors("#GGGGGG")).toEqual([...GAUNG_CHART_COLORS]);
  });
});

describe("WidgetRenderer helpers: formatKpiValue", () => {
  it("formats numbers using id-ID locale", () => {
    expect(formatKpiValue(0)).toBe("0");
    expect(formatKpiValue(1250000)).toBe("1.250.000");
    expect(formatKpiValue(42.75)).toBe("42,75");
  });

  it("formats null and undefined as em dash", () => {
    expect(formatKpiValue(null)).toBe("—");
    expect(formatKpiValue(undefined)).toBe("—");
  });

  it("passes strings through unchanged", () => {
    expect(formatKpiValue("Rp 4.2M")).toBe("Rp 4.2M");
    expect(formatKpiValue("98.4%")).toBe("98.4%");
  });
});

describe("WidgetRenderer Pure Light compliance", () => {
  it("obeys Nusantara Editorial Warm Light constraints with zero dark or forbidden hexes", () => {
    const dir = path.resolve(process.cwd(), "components/dashboard");
    const files = [
      "WidgetRenderer.tsx",
      "AnalyticWidgets.tsx",
      ...fs.readdirSync(path.join(dir, "widgets")).map((f) => `widgets/${f}`),
    ];
    const src = files.map((f) => fs.readFileSync(path.join(dir, f), "utf-8")).join("\n");

    for (const pattern of FORBIDDEN_DARK_PATTERNS) {
      expect(src, `WidgetRenderer.tsx matched forbidden dark pattern ${pattern}`).not.toMatch(
        pattern
      );
    }

    for (const pattern of FORBIDDEN_LOW_CONTRAST_HEXES) {
      expect(src, `WidgetRenderer.tsx matched forbidden low-contrast hex ${pattern}`).not.toMatch(
        pattern
      );
    }
  });
});
