// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

function collectUiFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "api" || entry.name === "__tests__" || entry.name === "node_modules") continue;
      collectUiFiles(full, acc);
    } else if (/\.(tsx|ts|css)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

const FORBIDDEN_PATTERNS = [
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

describe("Task 8: Repository-Wide 100% Pure Light UI Audit", () => {
  it("verifies zero dark theme remnants across all app/, components/, lib/antd-theme.ts, and OAuth HTML", () => {
    const root = process.cwd();
    const files = [
      ...collectUiFiles(path.join(root, "app")),
      ...collectUiFiles(path.join(root, "components")),
      path.join(root, "lib/antd-theme.ts"),
      path.join(root, "app/api/auth/callback/google/route.ts"),
    ];

    const violations: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(file, "utf-8");
      for (const pat of FORBIDDEN_PATTERNS) {
        if (pat.test(src)) {
          violations.push(`${path.relative(root, file)} matched ${pat}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
