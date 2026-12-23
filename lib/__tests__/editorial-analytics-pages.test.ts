// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const ANALYTICS_PAGES = [
  "app/(app)/streaming/page.tsx",
  "app/(app)/health-monitor/page.tsx",
  "app/(app)/tanya-data/page.tsx",
  "app/(app)/reverse-etl/page.tsx",
  "app/(app)/pipelines/page.tsx",
  "app/(app)/dashboards/page.tsx",
  "app/(app)/settings/page.tsx",
];

const FORBIDDEN_DARK = /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|rgba\(13,\s*13,\s*12|darkAlgorithm|theme="dark"|className="dark"|\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/i;

describe("Task 6: Editorial Mode — Streaming, Health, Tanya Data AI, Reverse ETL & Settings", () => {
  it("eliminates all dark colors across real-time, AI, governance, and list views", () => {
    for (const rel of ANALYTICS_PAGES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark references`).not.toMatch(FORBIDDEN_DARK);
    }
  });
});
