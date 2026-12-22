// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const NEW_DASHBOARD_PATH = path.join(ROOT, "app/(app)/dashboards/new/page.tsx");
/** The builder is the page plus its private components. */
function readBuilder() {
  const dir = path.join(path.dirname(NEW_DASHBOARD_PATH), "_components");
  return [NEW_DASHBOARD_PATH, ...fs.readdirSync(dir).map((f) => path.join(dir, f))]
    .map((f) => fs.readFileSync(f, "utf-8"))
    .join("\n");
}
const VIEW_DASHBOARD_PATH = path.join(ROOT, "app/(app)/dashboards/[id]/page.tsx");

describe("Visual Builder & Viewer Parity (Paket 2B)", () => {
  describe("app/(app)/dashboards/new/page.tsx (Builder)", () => {
    it("imports and renders shared WidgetRenderer in compact mode", () => {
      const src = readBuilder();
      expect(src).toMatch(/import\s+\{[^}]*WidgetRenderer[^}]*\}\s+from\s+["']@\/components\/dashboard\/WidgetRenderer["']/);
      expect(src).toContain("<WidgetRenderer");
      expect(src).toMatch(/compact=\{true\}|compact(?=\s|\/|>)/);
      expect(src).not.toContain("<PlaceholderChart");
    });

    it("calls /api/dashboards/preview/data for Live Data Preview", () => {
      const src = readBuilder();
      expect(src).toContain("/api/dashboards/preview/data");
    });

    it("locks desktop columns to 12 and removes broken dynamic column formula and broken table KPI", () => {
      const src = readBuilder();
      expect(src).toMatch(/cols=\{\{\s*lg:\s*12,\s*md:\s*12/);
      expect(src).not.toContain("Math.floor((width || 1200) / 95)");
      expect(src).not.toContain("xField: columns.length.toString()");
    });

    it("attaches containerRef to the center studio-canvas container", () => {
      const src = readBuilder();
      expect(src).toMatch(/<div[^>]*ref=\{containerRef\}[^>]*studio-canvas/);
    });

    it("enables Filter (WHERE) for all non-TEXT data widget types", () => {
      const src = readBuilder();
      expect(src).toMatch(
        /selectedWidget\.type\s*!==\s*["']TEXT["']\s*&&\s*widgetColumns\.length\s*>\s*0\s*&&\s*\([\s\S]{0,400}Filter \(WHERE\)/
      );
      expect(src).toContain("setWidgetCounter(widgets.length)");
    });

    it("implements duplicateWidget with Copy buttons in canvas header and inspector (Paket 3B)", () => {
      const src = readBuilder();
      expect(src).toMatch(/const\s+duplicateWidget\s*=/);
      expect(src).toContain("(Copy)");
      expect(src).toContain('aria-label="Duplicate widget"');
      expect(src).toContain("Duplicate Widget");
    });

    it("provides Sort (ORDER BY) controls (sortField & sortDir) and includes them in buildPreviewSignature (Paket 3B)", () => {
      const src = readBuilder();
      expect(src).toContain("Sort (ORDER BY)");
      expect(src).toMatch(/selectedWidget\.config\.sortField/);
      expect(src).toMatch(/selectedWidget\.config\.sortDir/);
      expect(src).toMatch(
        /function\s+buildPreviewSignature[\s\S]*?sortField:\s*w\.config\.sortField[\s\S]*?sortDir:\s*w\.config\.sortDir/
      );
    });
  });

  describe("app/(app)/dashboards/[id]/page.tsx (Viewer)", () => {
    it("imports and renders shared WidgetRenderer", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).toMatch(/import\s+\{[^}]*WidgetRenderer[^}]*\}\s+from\s+["']@\/components\/dashboard\/WidgetRenderer["']/);
      expect(src).toContain("<WidgetRenderer");
    });

    it("contains zero client-side SQL construction", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).not.toContain("SELECT ");
    });

    it("uses parallel batch fetch via POST /api/dashboards/${d.id}/data", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).toMatch(/\/api\/dashboards\/\$\{d\.id\}\/data/);
      expect(src).toMatch(/widgets:\s*dataWidgets\.map/);
    });

    it("honors saved gridX, gridY, gridW, gridH in a 12-column grid layout", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).toContain("repeat(12, minmax(0, 1fr))");
      expect(src).toContain("gridX");
      expect(src).toContain("gridY");
      expect(src).toContain("gridW");
      expect(src).toContain("gridH");
    });

    it("implements Global Filter Bar forwarding globalFilters to /api/dashboards/${d.id}/data (Paket 3B)", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).toContain("Global Filter");
      expect(src).toMatch(/globalFilters:\s*\w+/);
      expect(src).toMatch(/\/api\/lakehouse\/\$\{[^}]+\}\/\$\{[^}]+\}\/schema/);
      expect(src).toMatch(/\/api\/lakehouse\/\$\{[^}]+\}\/\$\{[^}]+\}\/distinct/);
    });

    it("implements Manual Refresh (RefreshCw) and Auto-Refresh interval (autoRefreshSec) (Paket 3B)", () => {
      const src = fs.readFileSync(VIEW_DASHBOARD_PATH, "utf-8");
      expect(src).toContain("RefreshCw");
      expect(src).toContain("autoRefreshSec");
      expect(src).toContain("setInterval");
      expect(src).toContain("clearInterval");
      expect(src).toContain("Diperbarui");
    });
  });
});
