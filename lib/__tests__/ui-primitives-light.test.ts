// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import path from "path";

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}));
vi.mock("recharts", () => ({
  BarChart: () => null,
  ComposedChart: () => null,
  Bar: () => null,
  PieChart: () => null,
  Pie: () => null,
  LineChart: () => null,
  Line: () => null,
  AreaChart: () => null,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
  Cell: () => null,
  ResponsiveContainer: () => null,
}));

const PRIMITIVE_FILES = [
  "components/charts.tsx",
  "components/DataQualityBadge.tsx",
  "components/AutoInsightCard.tsx",
  "components/StepIcon.tsx",
  "components/ErrorToast.tsx",
  "components/ui/table.tsx",
];

const FORBIDDEN_DARK =
  /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|darkAlgorithm|theme="dark"|className="dark"|\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/i;

describe("Task 3: Shared Light UI Primitives & Chart Theme Constants", () => {
  it("exports light-calibrated Recharts styling helpers from components/charts.tsx", async () => {
    const charts = await import("../../components/charts");
    expect(charts.CHART_TOOLTIP_STYLE.backgroundColor).toBe("#FFFFFF");
    expect(charts.CHART_TOOLTIP_STYLE.color).toBe("#1C1B18");
    expect(charts.CHART_AXIS_TICK.fill).toBe("#57534A");
    expect(charts.CHART_GRID_STROKE).toBe("#EAE5DA");
    expect(charts.GAUNG_CHART_COLORS[0]).toBe("#0D5C46");
  }, 30000);

  it("removes all dark hexes and dark Tailwind -900/-950 surface classes from shared components", () => {
    for (const rel of PRIMITIVE_FILES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark classes or hex`).not.toMatch(FORBIDDEN_DARK);
    }
  });

  it("keeps full opacity on DataQualityBadge label for WCAG AA contrast", () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), "components/DataQualityBadge.tsx"), "utf-8");
    expect(src).not.toMatch(/\bopacity-(?:75|80)\b/);
  });
});
