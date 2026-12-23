// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const PUBLIC_AUTH_FILES = [
  "app/page.tsx",
  "app/login/page.tsx",
  "app/register/page.tsx",
  "app/forgot-password/page.tsx",
  "app/reset-password/page.tsx",
  "app/api/auth/callback/google/route.ts",
  "app/share/[token]/page.tsx",
  "app/(app)/dashboards/[id]/print/page.tsx",
];

const FORBIDDEN_DARK =
  /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|rgba\(13,\s*13,\s*12|darkAlgorithm|theme="dark"|className="dark"|\b(?:bg|from|via|to|border)-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose|red|blue|indigo|purple)-(?:900|950)\b/i;

describe("Task 4: Public Landing, Auth Flows, OAuth Transition & Public Views", () => {
  it("contains zero dark backgrounds or dark Tailwind utilities across all public & auth files", () => {
    for (const rel of PUBLIC_AUTH_FILES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark styles`).not.toMatch(FORBIDDEN_DARK);
    }
  });

  it("renders Warm Light HTML transition screen in Google OAuth callback without dark flash", () => {
    const oauthSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/api/auth/callback/google/route.ts"),
      "utf-8"
    );
    expect(oauthSrc).toContain("#FAF8F5");
    expect(oauthSrc).toContain("#0D5C46");
  });
});
