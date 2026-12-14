import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  formatMetricValue,
  escapeCsvCell,
  serializeRowsToCsv,
} from "../formatters";

describe("Visual Builder Paket 4: Number Formatters & Safe CSV", () => {
  it("formats standard, compact Indonesian (Rb/Jt/M/T), currency_idr, and percent", () => {
    expect(formatMetricValue(null)).toBe("—");
    expect(formatMetricValue(1500, { numberFormat: "compact" })).toContain("Rb");
    expect(formatMetricValue(2_500_000, { numberFormat: "compact" })).toContain("Jt");
    expect(formatMetricValue(1_250_000_000, { numberFormat: "compact" })).toContain("M");
    expect(formatMetricValue(3_000_000_000_000, { numberFormat: "compact" })).toContain("T");

    const idrSmall = formatMetricValue(1250000, { numberFormat: "currency_idr" });
    expect(idrSmall).toMatch(/^Rp /);
    expect(idrSmall).toContain("1.250.000");

    const idrBillion = formatMetricValue(1_500_000_000, { numberFormat: "currency_idr" });
    expect(idrBillion).toMatch(/^Rp /);
    expect(idrBillion).toContain("M");

    expect(formatMetricValue(12.34, { numberFormat: "percent", decimals: 1 })).toContain("%");
    expect(
      formatMetricValue(42, { numberFormat: "standard", prefix: "~", suffix: " unit" })
    ).toBe("~42 unit");
  });

  it("neutralizes CSV formula injection and escapes quotes properly", () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(escapeCsvCell("@HYPERLINK")).toBe(`"'@HYPERLINK"`);
    expect(escapeCsvCell("Normal, text")).toBe(`"Normal, text"`);

    const csv = serializeRowsToCsv([
      { kota: "Jakarta", omzet: 1000 },
      { kota: "=EVIL()", omzet: 2000 },
    ]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('"kota","omzet"');
    expect(lines[2]).toContain(`"'=EVIL()"`);
  });
});

describe("Visual Builder Paket 4: Print & Public Share Unified Parity", () => {
  const rootDir = process.cwd();

  it("migrates print/page.tsx away from raw SQL to batch API and shared WidgetRenderer", () => {
    const printSrc = fs.readFileSync(
      path.join(rootDir, "app", "(app)", "dashboards", "[id]", "print", "page.tsx"),
      "utf-8"
    );
    expect(printSrc).toContain("WidgetRenderer");
    expect(printSrc).toContain("print-fidelity-grid");
    expect(printSrc).not.toContain("SELECT COUNT(*)");
    expect(printSrc).not.toContain("query: query");
  });

  it("unifies share/[token]/page.tsx to shared WidgetRenderer and 12-col grid", () => {
    const shareSrc = fs.readFileSync(
      path.join(rootDir, "app", "share", "[token]", "page.tsx"),
      "utf-8"
    );
    expect(shareSrc).toContain("WidgetRenderer");
    expect(shareSrc).toContain("public-fidelity-grid");
    expect(shareSrc).not.toContain("<BarChart");
  });

  it("includes grid coordinates in Public Share API response", () => {
    const apiSrc = fs.readFileSync(
      path.join(rootDir, "app", "api", "public", "dashboards", "[token]", "route.ts"),
      "utf-8"
    );
    expect(apiSrc).toContain("gridX: w.gridX");
    expect(apiSrc).toContain("gridW: w.gridW");
  });
});
