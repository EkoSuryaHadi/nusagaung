// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const STUDIO_FILES = [
  "components/pipeline/StudioHeaderBar.tsx",
  "components/pipeline/StudioStepCard.tsx",
  "app/(app)/pipelines/new/page.tsx",
  "app/(app)/pipelines/new/_components/constants.ts",
  "app/(app)/pipelines/new/_components/ui.tsx",
  "app/(app)/pipelines/new/_components/ConfigPanel.tsx",
  "app/(app)/pipelines/new/_components/JoinConfigPanel.tsx",
  "app/(app)/pipelines/new/_components/TransformConfigPanel.tsx",
  "app/(app)/pipelines/[id]/page.tsx",
  "app/(app)/lineage/page.tsx",
  "app/(app)/dashboards/new/page.tsx",
  "app/(app)/dashboards/new/_components/TemplateGallery.tsx",
  "app/(app)/dashboards/new/_components/WidgetConfigPanel.tsx",
  "app/(app)/dashboards/new/_components/constants.ts",
  "app/(app)/dashboards/[id]/page.tsx",
];

const FORBIDDEN_DARK =
  /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|rgba\(13,\s*13,\s*12|darkAlgorithm|theme="dark"|className="dark"|\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/i;

describe("Task 7: Studio Canvas Mode — Pipeline Designer, Lineage DAG & Visual Builder", () => {
  it("creates modular pipeline studio components and eliminates all dark refs across studio pages", () => {
    for (const rel of STUDIO_FILES) {
      const fullPath = path.resolve(process.cwd(), rel);
      expect(fs.existsSync(fullPath), `${rel} must exist`).toBe(true);
      const src = fs.readFileSync(fullPath, "utf-8");
      expect(src, `${rel} still contains dark styles`).not.toMatch(FORBIDDEN_DARK);
    }
  });

  it("integrates StudioHeaderBar and StudioStepCard in pipeline studio pages", () => {
    const newPipe = fs.readFileSync(
      path.resolve(process.cwd(), "app/(app)/pipelines/new/page.tsx"),
      "utf-8"
    );
    expect(newPipe).toContain("StudioHeaderBar");
    expect(newPipe).toContain("StudioStepCard");
  });
});
