// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { theme } from "antd";
import {
  enterpriseLightTheme,
  GAUNG_CHART_COLORS,
  MEDALLION_BADGE_STYLES,
  isStudioPathname,
  resolveBreadcrumbs,
} from "../antd-theme";

describe("Task 1: Nusantara Editorial Warm Light Theme Foundation", () => {
  it("configures Ant Design with defaultAlgorithm and Nusantara Emerald-Alabaster tokens", () => {
    expect(enterpriseLightTheme.algorithm).toBe(theme.defaultAlgorithm);
    expect(enterpriseLightTheme.token?.colorPrimary).toBe("#0D5C46");
    expect(enterpriseLightTheme.token?.colorBgBase).toBe("#FAF8F5");
    expect(enterpriseLightTheme.token?.colorBgContainer).toBe("#FFFFFF");
    expect(enterpriseLightTheme.token?.colorText).toBe("#1C1B18");
    expect(enterpriseLightTheme.token?.colorTextTertiary).toBe("#6E685C");
    expect(enterpriseLightTheme.components?.Menu?.groupTitleColor).toBe("#6E685C");
  });

  it("exposes light-calibrated chart palette and Medallion tier styles", () => {
    expect(GAUNG_CHART_COLORS[0]).toBe("#0D5C46");
    expect(GAUNG_CHART_COLORS.length).toBeGreaterThanOrEqual(6);
    expect(MEDALLION_BADGE_STYLES.BRONZE.text).toBe("#9E472A");
    expect(MEDALLION_BADGE_STYLES.SILVER.text).toBe("#3F4E63");
    expect(MEDALLION_BADGE_STYLES.GOLD.text).toBe("#8F5B14");
  });

  it("correctly classifies studio vs editorial routes and breadcrumbs", () => {
    expect(isStudioPathname("/pipelines/new")).toBe(true);
    expect(isStudioPathname("/pipelines/42")).toBe(true);
    expect(isStudioPathname("/lineage")).toBe(true);
    expect(isStudioPathname("/dashboards/new")).toBe(true);
    expect(isStudioPathname("/dashboards/12")).toBe(true);
    expect(isStudioPathname("/dashboards/12/print")).toBe(false);
    expect(isStudioPathname("/pipelines")).toBe(false);
    expect(isStudioPathname("/dashboard")).toBe(false);

    const crumb = resolveBreadcrumbs("/pipelines/new");
    expect(crumb.group).toBe("Rekayasa Data");
    expect(crumb.trail).toEqual(["Rekayasa Data", "ETL Pipelines", "Buat Pipeline"]);
  });

  it("removes dark class from app/layout.tsx and dark root tokens from app/globals.css", () => {
    const layoutSrc = fs.readFileSync(path.resolve(process.cwd(), "app/layout.tsx"), "utf-8");
    expect(layoutSrc).not.toContain('className="dark"');
    expect(layoutSrc).toContain("AntdRegistry");

    const appLayoutSrc = fs.readFileSync(path.resolve(process.cwd(), "app/(app)/layout.tsx"), "utf-8");
    expect(appLayoutSrc).not.toContain("AntdRegistry");

    const registrySrc = fs.readFileSync(path.resolve(process.cwd(), "components/AntdRegistry.tsx"), "utf-8");
    expect(registrySrc).toContain("ConfigProvider");
    expect(registrySrc).toContain("enterpriseLightTheme");

    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), "app/globals.css"), "utf-8");
    expect(cssSrc).toContain("color-scheme: light;");
    expect(cssSrc).toContain("--bg-root: #FAF8F5");
    expect(cssSrc).toContain("--emerald-700: #0D5C46");
    expect(cssSrc).toContain("--text-muted: #6E685C;");
    expect(cssSrc).toMatch(/\.studio-canvas\s*\{[\s\S]*?background-color:\s*var\(--bg-surface\);[\s\S]*?background-image:\s*radial-gradient\(var\(--border-default\)\s*1px,\s*transparent\s*1px\);/);
    expect(cssSrc).toMatch(/\.btn\s*\{[\s\S]*?text-decoration:\s*none;/);
    expect(cssSrc).toMatch(/\.btn-primary:hover\s*\{[\s\S]*?color:\s*#FFFFFF;/);
    expect(cssSrc).not.toContain("#0d0d0c");
    expect(cssSrc).not.toContain("#151412");
    expect(cssSrc).not.toContain("#1c1a17");
  });
});
