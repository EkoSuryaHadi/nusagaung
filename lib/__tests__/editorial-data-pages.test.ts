// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const DATA_PAGES = [
  "app/(app)/dashboard/page.tsx",
  "app/(app)/sources/page.tsx",
  "app/(app)/sources/new/page.tsx",
  "app/(app)/sources/new/_components/DatabaseForm.tsx",
  "app/(app)/sources/new/_components/FileUploadForm.tsx",
  "app/(app)/sources/new/_components/SheetsForm.tsx",
  "app/(app)/sources/new/_components/SuccessScreen.tsx",
  "app/(app)/sources/[id]/page.tsx",
  "app/(app)/sources/[id]/edit/page.tsx",
  "app/(app)/lakehouse/page.tsx",
  "app/(app)/lakehouse/[layer]/[table]/page.tsx",
];

const FORBIDDEN_DARK = /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|rgba\(13,\s*13,\s*12|darkAlgorithm|theme="dark"|className="dark"|\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/i;

describe("Task 5: Editorial Mode — Executive Dashboard, Sources & Lakehouse Pages", () => {
  it("eliminates all dark hardcoded colors and dark Tailwind utilities across the editorial data pages", () => {
    for (const rel of DATA_PAGES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still has dark references`).not.toMatch(FORBIDDEN_DARK);
    }
  });

  it("renders Medallion 3-Tier light summary strip on Executive Dashboard", () => {
    const dashSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/(app)/dashboard/page.tsx"),
      "utf-8"
    );
    expect(dashSrc).toContain("BRONZE");
    expect(dashSrc).toContain("SILVER");
    expect(dashSrc).toContain("GOLD");
    expect(dashSrc).toContain("MEDALLION_BADGE_STYLES");
  });
});
