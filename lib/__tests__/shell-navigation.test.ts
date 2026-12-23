// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import path from "path";

vi.mock("antd", () => ({
  Layout: { Header: () => null, Sider: () => null, Content: () => null },
  Menu: () => null,
  Button: () => null,
  Badge: () => null,
  Avatar: () => null,
  Dropdown: () => null,
  Tooltip: () => null,
  Modal: () => null,
  Input: () => null,
  List: { Item: () => null },
  Tag: () => null,
  Drawer: () => null,
  Empty: () => null,
  message: { success: () => {}, error: () => {}, info: () => {} },
  theme: { defaultAlgorithm: () => ({}) },
}));

vi.mock("@ant-design/icons", () =>
  new Proxy(
    {},
    {
      has: () => true,
      get: (_target, prop) => {
        if (prop === "then") return undefined;
        if (prop === "__esModule") return true;
        return () => null;
      },
    }
  )
);
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: () => {} }),
}));

const SHELL_FILES = [
  "components/EnterpriseLayout.tsx",
  "components/TenantSelector.tsx",
  "components/CommandPalette.tsx",
  "components/NotificationCenter.tsx",
  "app/(app)/components/ChatPanel.tsx",
  "components/Sidebar.tsx",
];

const FORBIDDEN_DARK = /#0F1117|#161922|#1E222D|#1A1E29|#0d0d0c|#151412|#141412|#1c1a17|#1a1917|#222736|theme="dark"|enterpriseDarkTheme|amber-950|\bbg-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose)-(?:900|950)\b/i;

const FORBIDDEN_LOW_CONTRAST_MUTED = /#857F72|#64748B|#94A3B8/i;

describe("Task 2: Hybrid App Shell, 4-Group Sidebar & Light Overlays", () => {
  it("eliminates all dark hex codes, dark bg utilities, and theme='dark' from shell & overlay components", () => {
    for (const rel of SHELL_FILES) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(content, `${rel} still contains forbidden dark tokens`).not.toMatch(FORBIDDEN_DARK);
      expect(content, `${rel} contains forbidden low-contrast muted color`).not.toMatch(
        FORBIDDEN_LOW_CONTRAST_MUTED
      );
    }
  });

  it("defines the 4 canonical workflow navigation groups, hybrid studio switch, breadcrumbs, and copilot toggle", () => {
    const layoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "components/EnterpriseLayout.tsx"),
      "utf-8"
    );
    expect(layoutSrc).toContain("RINGKASAN");
    expect(layoutSrc).toContain("REKAYASA DATA");
    expect(layoutSrc).toContain("LAKEHOUSE & TATA KELOLA");
    expect(layoutSrc).toContain("ANALITIK & AI");
    expect(layoutSrc).toContain("isStudioPathname");
    expect(layoutSrc).toContain("resolveBreadcrumbs");
    expect(layoutSrc).toContain("gaung:toggle-copilot");
    expect(layoutSrc).toContain('theme="light"');
    expect(layoutSrc).toContain("studio-canvas");
    expect(layoutSrc).toContain("Cari tabel, pipeline, perintah...");
    // Status mesin tidak boleh ditulis tetap di header; status asli ada di /health-monitor.
    expect(layoutSrc).not.toContain("DuckDB 10GB+ Aktif");

    const chatSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/(app)/components/ChatPanel.tsx"),
      "utf-8"
    );
    expect(chatSrc).toContain("gaung:toggle-copilot");
  });

  it("accurately resolves selected navigation keys without confusing /dashboard and /dashboards", async () => {
    const { resolveSelectedNavKey } = await import("@/components/EnterpriseLayout");
    const keys = [
      "/dashboard",
      "/sources",
      "/pipelines",
      "/streaming",
      "/lakehouse",
      "/lineage",
      "/health-monitor",
      "/dashboards",
      "/tanya-data",
      "/reverse-etl",
      "/settings",
    ];
    expect(resolveSelectedNavKey("/dashboard", keys)).toBe("/dashboard");
    expect(resolveSelectedNavKey("/dashboards", keys)).toBe("/dashboards");
    expect(resolveSelectedNavKey("/dashboards/exec-overview", keys)).toBe("/dashboards");
    expect(resolveSelectedNavKey("/pipelines/new", keys)).toBe("/pipelines");
    expect(resolveSelectedNavKey("/lakehouse/gold_sales", keys)).toBe("/lakehouse");
  });
});
