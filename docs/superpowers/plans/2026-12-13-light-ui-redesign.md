# GaungNusa Nusantara Editorial Warm Light UI/UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mentransformasi 100% antarmuka GaungNusa (26 halaman, 15 komponen bersama, jembatan Ant Design Pro, dan template OAuth) dari tema gelap terfragmentasi menjadi sistem desain **Nusantara Editorial Warm Light (100% Pure Light)** dengan arsitektur **Hybrid Editorial + Studio Canvas** dan navigasi 4 kelompok alur kerja.

**Architecture:**
- **Single Token Source of Truth**: Menetapkan seluruh variabel permukaan kertas hangat (`#FAF8F5`, `#F4F0E8`, `#FFFFFF`), tipografi kontras tinggi WCAG AA/AAA (`#1C1B18`, `#57534A`), aksen utama Deep Nusantara Emerald (`#0D5C46`), dan warna semantik Medallion (Bronze `#9E472A`, Silver `#3F4E63`, Burnished Gold `#8F5B14`) di [globals.css](file:///e:/Project/gaungnusa-2026/gaungnusa/app/globals.css), yang dihubungkan 1-ke-1 ke `theme.defaultAlgorithm` di [antd-theme.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/antd-theme.ts).
- **Hybrid App Shell (`editorial` vs `studio`)**: Merombak [EnterpriseLayout.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/EnterpriseLayout.tsx) menjadi kerangka tunggal dengan Sidebar Warm Stone (`#F4F0E8`) berisi 4 grup alur kerja, Header Alabaster `56px` ber-breadcrumb otomatis, serta deteksi rute `isStudioPathname()` yang mengalihkan area konten antara halaman bacaan analitik (`editorial`) dan kanvas interaktif penuh layar bertitik (`studio`).
- **Full Surface & Canvas Migration**: Menghapus seluruh 144 referensi gelap (hex gelap `#0F1117`/`#161922`/`#0d0d0c`, kelas Tailwind `-900`/`-950`, `darkAlgorithm`, `theme="dark"`, `className="dark"`) di seluruh halaman publik, autentikasi, tabel `ProTable`, grafik Recharts, AI Studio, hingga ekstraksi sub-komponen modular pada kanvas Pipeline Builder, dijaga oleh suite audit regresi otomatis Vitest.

**Architecture Diagram:**

```mermaid
flowchart TD
    subgraph Foundation["Task 1: Design System Foundation"]
        CSS["app/globals.css\n(:root Nusantara Warm Light Tokens)"]
        AntD["lib/antd-theme.ts\n(enterpriseLightTheme + GAUNG_CHART_COLORS + isStudioPathname)"]
        Root["app/layout.tsx\n(Remove html.dark + AntdRegistry)"]
    end

    subgraph Shell["Task 2 & 3: Hybrid App Shell & Shared Primitives"]
        EL["components/EnterpriseLayout.tsx\n(4 Nav Groups + Breadcrumb + Editorial/Studio Switch)"]
        Overlays["CommandPalette • NotificationCenter • ChatPanel • TenantSelector"]
        Primitives["DataQualityBadge • AutoInsightCard • StepIcon • charts.tsx • ui/table"]
    end

    subgraph Surfaces["Task 4–7: 26 Application Pages & Studio Canvases"]
        Public["Task 4: Landing, Login/Register Split-Screen, OAuth HTML, Share & Print"]
        Edit1["Task 5: Executive Dashboard, Data Sources (4 pages) & Lakehouse (2 pages)"]
        Edit2["Task 6: Streaming, Engine Health, Tanya Data AI, Reverse ETL, Lists & Settings"]
        Studio["Task 7: Modular Pipeline Studio, Lineage DAG & Visual Dashboard Builder"]
    end

    subgraph Gate["Task 8: Release Verification Gate"]
        Audit["lib/__tests__/zero-dark-audit.test.ts\n(0 Dark Refs + Vitest + Next Production Build)"]
    end

    CSS --> AntD --> Root --> EL
    EL --> Overlays
    AntD --> Primitives
    EL --> Public
    EL --> Edit1
    EL --> Edit2
    EL --> Studio
    Primitives --> Edit1
    Primitives --> Edit2
    Primitives --> Studio
    Public --> Audit
    Edit1 --> Audit
    Edit2 --> Audit
    Studio --> Audit
```

**Tech Stack:** Next.js 16.2 (App Router), React 19, TypeScript 5, Ant Design 5.29 (`antd`, `@ant-design/icons`, `@ant-design/nextjs-registry`), Tailwind CSS v4, Recharts 3.9, Lucide React, Vitest 2.1.

**Spec:** [2026-12-13-light-ui-redesign-design.md](file:///e:/Project/gaungnusa-2026/gaungnusa/docs/superpowers/specs/2026-12-13-light-ui-redesign-design.md)

## Global Constraints
- **100% Pure Light Mode**: Dilarang meninggalkan `className="dark"`, `theme.darkAlgorithm`, `theme="dark"`, latar gelap `#0F1117`/`#161922`/`#0d0d0c`/`#151412`/`#141412`/`#1c1a17`/`#1E222D`, atau kelas latar gelap Tailwind (`bg-*-900`, `bg-*-950`) pada komponen UI.
- **Standar Kontras WCAG AA/AAA**: Seluruh teks normal wajib memiliki kontras ≥ `4.5:1` di atas `#FAF8F5` / `#FFFFFF` (jangan gunakan emas terang `#D4A853` untuk teks kecil di atas latar putih; gunakan `--gold-700: #8F5B14` atau `--emerald-700: #0D5C46`).
- **Stabilitas API & Data**: Redesain hanya mengubah lapisan presentasi UI/UX tanpa mengubah kontrak endpoint backend, skema Prisma, atau logika bisnis query data.
- **Proteksi Working Tree Git**: Saat melakukan `git commit` per task, selalu gunakan `git add <daftar-file-spesifik>` agar file pra-eksisting di luar task tidak ikut ter-stage secara tidak sengaja.

---

### Task 1: Core Design Tokens, Light Ant Design Pro Bridge & Root HTML Foundation

**Files:**
- Create: [lib/\_\_tests\_\_/light-theme.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/light-theme.test.ts)
- Modify: [lib/antd-theme.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/antd-theme.ts)
- Modify: [app/globals.css](file:///e:/Project/gaungnusa-2026/gaungnusa/app/globals.css)
- Modify: [app/layout.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/layout.tsx)

**Interfaces:**
- Produces from `lib/antd-theme.ts`:
  - `enterpriseLightTheme: ThemeConfig` (plus backward-compatible alias `enterpriseDarkTheme` pointing to `enterpriseLightTheme` until Task 2 swaps the import)
  - `GAUNG_CHART_COLORS: readonly string[]` (`["#0D5C46", "#C4841D", "#B85C3A", "#3F4E63", "#2A7B6F", "#8C5E3C"]`)
  - `MEDALLION_BADGE_STYLES: Record<"BRONZE" | "SILVER" | "GOLD", { bg: string; text: string; border: string; label: string }>`
  - `isStudioPathname(pathname: string): boolean`
  - `resolveBreadcrumbs(pathname: string): { group: string; current: string; trail: string[] }`

- [ ] **Step 1: Write the failing test in `lib/__tests__/light-theme.test.ts`**

```typescript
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

    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), "app/globals.css"), "utf-8");
    expect(cssSrc).toContain("--bg-root: #FAF8F5");
    expect(cssSrc).toContain("--emerald-700: #0D5C46");
    expect(cssSrc).not.toContain("#0d0d0c");
    expect(cssSrc).not.toContain("#151412");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/light-theme.test.ts`
Expected: FAIL (`enterpriseLightTheme` / `isStudioPathname` / `resolveBreadcrumbs` are not exported from `lib/antd-theme.ts`).

- [ ] **Step 3: Implement `lib/antd-theme.ts`, `app/globals.css`, and `app/layout.tsx`**

Update [lib/antd-theme.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/antd-theme.ts) completely:
```typescript
import { ThemeConfig, theme } from "antd";

export const GAUNG_CHART_COLORS = [
  "#0D5C46", // Deep Nusantara Emerald
  "#C4841D", // Burnished Batik Gold
  "#B85C3A", // Terracotta Bronze
  "#3F4E63", // Mineral Silver Slate
  "#2A7B6F", // Teal Sage
  "#8C5E3C", // Warm Umber
] as const;

export const MEDALLION_BADGE_STYLES = {
  BRONZE: {
    bg: "#FDF0EB",
    text: "#9E472A",
    border: "#F3CEBF",
    label: "Bronze • Mentah",
  },
  SILVER: {
    bg: "#EEF2F6",
    text: "#3F4E63",
    border: "#CFD8E3",
    label: "Silver • Bersih",
  },
  GOLD: {
    bg: "#FCF5E3",
    text: "#8F5B14",
    border: "#EAD096",
    label: "Gold • Analitik",
  },
} as const;

export function isStudioPathname(pathname: string): boolean {
  if (!pathname) return false;
  if (pathname === "/lineage") return true;
  if (pathname === "/pipelines/new" || /^\/pipelines\/[^/]+$/.test(pathname)) return true;
  if (pathname === "/dashboards/new" || /^\/dashboards\/[^/]+$/.test(pathname)) return true;
  return false;
}

const ROUTE_META: Array<{
  match: (p: string) => boolean;
  group: string;
  trail: (p: string) => string[];
}> = [
  { match: (p) => p === "/dashboard", group: "Ringkasan", trail: () => ["Ringkasan", "Dashboard Eksekutif"] },
  { match: (p) => p === "/sources/new", group: "Rekayasa Data", trail: () => ["Rekayasa Data", "Data Sources", "Tambah Sumber"] },
  { match: (p) => p.startsWith("/sources/"), group: "Rekayasa Data", trail: () => ["Rekayasa Data", "Data Sources", "Detail Sumber"] },
  { match: (p) => p === "/sources", group: "Rekayasa Data", trail: () => ["Rekayasa Data", "Data Sources"] },
  { match: (p) => p === "/pipelines/new", group: "Rekayasa Data", trail: () => ["Rekayasa Data", "ETL Pipelines", "Buat Pipeline"] },
  { match: (p) => p.startsWith("/pipelines/"), group: "Rekayasa Data", trail: () => ["Rekayasa Data", "ETL Pipelines", "Studio Pipeline"] },
  { match: (p) => p === "/pipelines", group: "Rekayasa Data", trail: () => ["Rekayasa Data", "ETL Pipelines"] },
  { match: (p) => p === "/streaming", group: "Rekayasa Data", trail: () => ["Rekayasa Data", "Streaming Monitor"] },
  { match: (p) => p.startsWith("/lakehouse/"), group: "Lakehouse & Tata Kelola", trail: () => ["Lakehouse & Tata Kelola", "Lakehouse Explorer", "Inspeksi Tabel"] },
  { match: (p) => p === "/lakehouse", group: "Lakehouse & Tata Kelola", trail: () => ["Lakehouse & Tata Kelola", "Lakehouse Explorer"] },
  { match: (p) => p === "/lineage", group: "Lakehouse & Tata Kelola", trail: () => ["Lakehouse & Tata Kelola", "Data Lineage"] },
  { match: (p) => p === "/health-monitor", group: "Lakehouse & Tata Kelola", trail: () => ["Lakehouse & Tata Kelola", "Engine Health"] },
  { match: (p) => p === "/dashboards/new", group: "Analitik & AI", trail: () => ["Analitik & AI", "Visual Builder", "Dashboard Baru"] },
  { match: (p) => p.startsWith("/dashboards/"), group: "Analitik & AI", trail: () => ["Analitik & AI", "Visual Builder", "Studio Dashboard"] },
  { match: (p) => p === "/dashboards", group: "Analitik & AI", trail: () => ["Analitik & AI", "Visual Builder"] },
  { match: (p) => p === "/tanya-data", group: "Analitik & AI", trail: () => ["Analitik & AI", "Tanya Data AI"] },
  { match: (p) => p === "/reverse-etl", group: "Analitik & AI", trail: () => ["Analitik & AI", "Reverse ETL"] },
  { match: (p) => p.startsWith("/settings"), group: "Administrasi", trail: () => ["Administrasi", "Pengaturan & Tata Kelola"] },
];

export function resolveBreadcrumbs(pathname: string): {
  group: string;
  current: string;
  trail: string[];
} {
  const found = ROUTE_META.find((r) => r.match(pathname));
  if (found) {
    const trail = found.trail(pathname);
    return { group: found.group, current: trail[trail.length - 1], trail };
  }
  return { group: "Workspace", current: "GaungNusa", trail: ["Workspace", "GaungNusa"] };
}

export const enterpriseLightTheme: ThemeConfig = {
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: "#0D5C46",
    colorInfo: "#0D5C46",
    colorSuccess: "#15803D",
    colorWarning: "#B45309",
    colorError: "#B42318",
    colorBgBase: "#FAF8F5",
    colorBgLayout: "#FAF8F5",
    colorBgContainer: "#FFFFFF",
    colorBgElevated: "#FFFFFF",
    colorBorder: "#EAE5DA",
    colorBorderSecondary: "#EFECE4",
    colorText: "#1C1B18",
    colorTextSecondary: "#57534A",
    colorTextTertiary: "#857F72",
    borderRadius: 8,
    fontFamily: "var(--font-body), -apple-system, BlinkMacSystemFont, sans-serif",
  },
  components: {
    Layout: {
      bodyBg: "#FAF8F5",
      headerBg: "#FAF8F5",
      siderBg: "#F4F0E8",
    },
    Menu: {
      itemBg: "transparent",
      subMenuItemBg: "transparent",
      itemColor: "#57534A",
      itemHoverColor: "#1C1B18",
      itemHoverBg: "rgba(221, 214, 199, 0.45)",
      itemSelectedBg: "#E6F2EE",
      itemSelectedColor: "#0D5C46",
      groupTitleColor: "#857F72",
      groupTitleFontSize: 11,
    },
    Table: {
      colorBgContainer: "#FFFFFF",
      headerBg: "#F4F0E8",
      headerColor: "#57534A",
      rowHoverBg: "#FAF8F5",
      borderColor: "#EAE5DA",
    },
    Card: {
      colorBgContainer: "#FFFFFF",
      colorBorderSecondary: "#EAE5DA",
    },
    Modal: {
      contentBg: "#FFFFFF",
      headerBg: "#FFFFFF",
    },
    Drawer: {
      colorBgElevated: "#FFFFFF",
    },
    Input: {
      colorBgContainer: "#FFFFFF",
      activeBorderColor: "#0D5C46",
      hoverBorderColor: "#127358",
    },
    Select: {
      colorBgContainer: "#FFFFFF",
      optionSelectedBg: "#E6F2EE",
      optionSelectedColor: "#0D5C46",
    },
    Button: {
      primaryShadow: "0 1px 2px rgba(13, 92, 70, 0.18)",
      fontWeight: 500,
    },
  },
};

// Temporary alias so existing imports keep compiling cleanly until Task 2 replaces them
export const enterpriseDarkTheme = enterpriseLightTheme;
```

Replace [app/globals.css](file:///e:/Project/gaungnusa-2026/gaungnusa/app/globals.css) with the complete **Nusantara Editorial Warm Light** token & utility stylesheet (including backward-compatible token mappings `--gold-400` → `#8F5B14`, `--gold-500` → `#0D5C46` or `#A66A18`, `--clay-400` → `#9E472A`, `--sage-400` → `#0D5C46` so all 818 existing CSS-var references immediately obtain WCAG AA/AAA light contrast, plus `.studio-canvas` dotted grid):
```css
@import url('https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700&family=JetBrains+Mono:wght@400;500;600&display=swap');
@import "tailwindcss";

/* ═══════════════════════════════════════════════════════════
   GAUNG NUSA DESIGN SYSTEM — "NUSANTARA EDITORIAL WARM LIGHT"
   100% Pure Light • Warm Alabaster, Crisp White, Deep Emerald & Burnished Gold
   ═══════════════════════════════════════════════════════════ */

:root {
  /* Surfaces — Warm Paper & Crisp Card White */
  --bg-root: #FAF8F5;
  --bg-sidebar: #F4F0E8;
  --bg-surface: #FFFFFF;
  --bg-elevated: #FFFFFF;
  --bg-subtle: #EFECE4;
  --bg-overlay: rgba(28, 27, 24, 0.35);

  /* Primary Brand — Deep Nusantara Emerald */
  --emerald-700: #0D5C46;
  --emerald-600: #127358;
  --emerald-500: #1A8C6D;
  --emerald-tint: #E6F2EE;
  --emerald-border: #BCE3D6;

  /* Heritage Accent & Gold Tier — Burnished Batik Gold (WCAG Light Safe) */
  --gold-700: #8F5B14;
  --gold-600: #A66A18;
  --gold-500: #C4841D;
  --gold-400: #8F5B14; /* Mapped to high-contrast burnished gold for text legibility on light */
  --gold-tint: #FCF5E3;
  --gold-border: #EAD096;
  --gold-dim: rgba(196, 132, 29, 0.10);
  --gold-glow: rgba(196, 132, 29, 0.24);

  /* Medallion Bronze (Terracotta) & Silver (Mineral Slate) + Danger */
  --bronze-700: #9E472A;
  --bronze-tint: #FDF0EB;
  --bronze-border: #F3CEBF;
  --clay-400: #9E472A;
  --clay-500: #B85C3A;
  --clay-dim: rgba(184, 92, 58, 0.12);

  --silver-700: #3F4E63;
  --silver-tint: #EEF2F6;
  --silver-border: #CFD8E3;

  --sage-400: #0D5C46;
  --sage-dim: #E6F2EE;

  --danger-700: #B42318;
  --danger-tint: #FEF3F2;
  --danger-border: #FECDCA;

  /* Typography Ink — High Contrast Warm Charcoal */
  --text-primary: #1C1B18;
  --text-secondary: #57534A;
  --text-muted: #857F72;

  /* Hairline Warm Borders */
  --border-subtle: #EAE5DA;
  --border-default: #DDD6C7;
  --border-strong: #C7BFA9;

  /* Radius */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 18px;

  /* Layered Daylight Shadows */
  --shadow-card: 0 1px 2px rgba(28, 27, 24, 0.04), 0 2px 8px rgba(28, 27, 24, 0.03);
  --shadow-elevated: 0 4px 12px rgba(28, 27, 24, 0.08), 0 16px 32px rgba(28, 27, 24, 0.06);
  --shadow-glow: 0 0 0 3px rgba(13, 92, 70, 0.12);

  /* Typography */
  --font-display: 'Newsreader', Georgia, serif;
  --font-body: 'DM Sans', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
}

body {
  background: var(--bg-root);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-weight: 400;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: var(--border-strong);
  border-radius: 3px;
}
::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }

::selection {
  background: var(--emerald-tint);
  color: var(--emerald-700);
}

/* Studio Dotted Canvas Pattern */
.studio-canvas {
  background-color: var(--bg-surface);
  background-image: radial-gradient(var(--border-default) 1px, transparent 1px);
  background-size: 20px 20px;
}

/* Surface Cards */
.card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: border-color 180ms cubic-bezier(0.2, 0, 0, 1), box-shadow 180ms cubic-bezier(0.2, 0, 0, 1), transform 180ms cubic-bezier(0.2, 0, 0, 1);
}
.card:hover {
  border-color: var(--border-default);
  box-shadow: var(--shadow-elevated);
}
.card-raised {
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-elevated);
}
.card-glow {
  background: var(--bg-surface);
  border: 1px solid var(--emerald-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

/* Tactile Editorial Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  padding: 9px 16px;
  border-radius: var(--radius-md);
  font-family: var(--font-body); font-weight: 500; font-size: 13.5px;
  transition: all 160ms cubic-bezier(0.2, 0, 0, 1);
  cursor: pointer;
  border: 1px solid transparent;
  text-decoration: none;
}
.btn-primary {
  background: var(--emerald-700);
  color: #FFFFFF;
  border-color: var(--emerald-700);
  box-shadow: 0 1px 2px rgba(13, 92, 70, 0.18);
}
.btn-primary:hover {
  background: var(--emerald-600);
  border-color: var(--emerald-600);
  color: #FFFFFF;
  transform: translateY(-1px);
}
.btn-secondary {
  background: var(--bg-surface);
  color: var(--text-primary);
  border-color: var(--border-default);
}
.btn-secondary:hover {
  border-color: var(--emerald-700);
  color: var(--emerald-700);
  background: var(--emerald-tint);
}
.btn-ghost {
  background: transparent;
  color: var(--text-secondary);
}
.btn-ghost:hover {
  color: var(--text-primary);
  background: var(--bg-subtle);
}
.btn-danger {
  background: var(--danger-tint);
  color: var(--danger-700);
  border-color: var(--danger-border);
}
.btn-danger:hover {
  background: #FEE4E2;
  border-color: var(--danger-700);
}

/* Semantic Badges */
.badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px; font-weight: 600; letter-spacing: 0.03em;
  text-transform: uppercase;
}
.badge-active {
  background: var(--emerald-tint);
  color: var(--emerald-700);
  border: 1px solid var(--emerald-border);
}
.badge-draft {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
}
.badge-bronze {
  background: var(--bronze-tint);
  color: var(--bronze-700);
  border: 1px solid var(--bronze-border);
}
.badge-silver {
  background: var(--silver-tint);
  color: var(--silver-700);
  border: 1px solid var(--silver-border);
}
.badge-gold {
  background: var(--gold-tint);
  color: var(--gold-700);
  border: 1px solid var(--gold-border);
}

/* Inputs & Selects */
.input {
  width: 100%;
  padding: 9px 13px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-family: var(--font-body); font-size: 14px; font-weight: 400;
  transition: border-color 160ms, box-shadow 160ms;
  outline: none;
}
.input::placeholder { color: var(--text-muted); }
.input:focus {
  border-color: var(--emerald-700);
  box-shadow: 0 0 0 3px var(--emerald-tint);
}

.select-wrap { position: relative; }
.select-wrap select {
  appearance: none;
  width: 100%;
  padding: 9px 36px 9px 13px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-family: var(--font-body); font-size: 14px;
  cursor: pointer;
  outline: none;
  transition: border-color 160ms;
}
.select-wrap select:focus {
  border-color: var(--emerald-700);
  box-shadow: 0 0 0 3px var(--emerald-tint);
}
.select-wrap::after {
  content: '▾'; position: absolute; right: 12px; top: 50%;
  transform: translateY(-50%); color: var(--text-muted);
  font-size: 11px; pointer-events: none;
}

.divider {
  height: 1px;
  background: var(--border-subtle);
  border: none;
}

.empty-state {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 14px; padding: 56px 24px;
  text-align: center;
  position: relative;
  background: var(--bg-surface);
  border: 1px dashed var(--border-default);
  border-radius: var(--radius-lg);
}
.empty-state h3 {
  font-family: var(--font-display); font-size: 20px; font-weight: 500;
  color: var(--text-primary);
}

.skeleton {
  background: linear-gradient(110deg, #EFECE4 30%, #F8F6F1 50%, #EFECE4 70%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
  border-radius: var(--radius-md);
}
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.page-enter {
  animation: fadeSlideIn 240ms cubic-bezier(0.2, 0, 0, 1);
}
@keyframes fadeSlideIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.stagger > * {
  animation: fadeSlideIn 280ms cubic-bezier(0.2, 0, 0, 1) both;
}
.stagger > *:nth-child(1) { animation-delay: 30ms; }
.stagger > *:nth-child(2) { animation-delay: 60ms; }
.stagger > *:nth-child(3) { animation-delay: 90ms; }
.stagger > *:nth-child(4) { animation-delay: 120ms; }

.link-echo {
  position: relative;
  text-decoration: none;
  color: var(--emerald-700);
  font-weight: 500;
}
.link-echo:hover {
  color: var(--emerald-600);
  text-decoration: underline;
}

.pipeline-card {
  border-left: 3px solid transparent;
  transition: border-color 180ms cubic-bezier(0.2, 0, 0, 1);
}
.pipeline-card:hover {
  border-left-color: var(--emerald-700);
}
```

Update [app/layout.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/layout.tsx) to remove `className="dark"`, include `AntdRegistry` + `ConfigProvider` at root so auth/public pages also inherit the light AntD theme cleanly:
```tsx
import type { Metadata } from "next";
import { ConfigProvider } from "antd";
import AntdRegistry from "@/components/AntdRegistry";
import { enterpriseLightTheme } from "@/lib/antd-theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "GaungNusa — Enterprise Data Lakehouse Platform",
  description: "Modern Medallion Data Lakehouse, Zero-Code ETL Pipelines, and AI Analytics Platform.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body
        className="min-h-screen text-(--text-primary) antialiased selection:bg-[#E6F2EE] selection:text-[#0D5C46]"
        style={{ background: "var(--bg-root)", fontFamily: "var(--font-body)" }}
      >
        <AntdRegistry>
          <ConfigProvider theme={enterpriseLightTheme}>{children}</ConfigProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/light-theme.test.ts`
Expected: PASS (4/4 tests).

- [ ] **Step 5: Commit Task 1**

```bash
git add lib/antd-theme.ts app/globals.css app/layout.tsx lib/__tests__/light-theme.test.ts
git commit -m "feat(design-system): establish Nusantara Editorial Warm Light tokens and AntD light bridge"
```

---

### Task 2: Hybrid App Shell (`editorial` vs `studio`), 4-Group Navigation & Global Overlays

**Files:**
- Create: [lib/\_\_tests\_\_/shell-navigation.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/shell-navigation.test.ts)
- Modify: [components/EnterpriseLayout.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/EnterpriseLayout.tsx)
- Modify: [components/TenantSelector.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/TenantSelector.tsx)
- Modify: [components/CommandPalette.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/CommandPalette.tsx)
- Modify: [components/NotificationCenter.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/NotificationCenter.tsx)
- Modify: [app/(app)/components/ChatPanel.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/components/ChatPanel.tsx)
- Modify: [components/Sidebar.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/Sidebar.tsx)

**Interfaces:**
- Consumes: `enterpriseLightTheme`, `isStudioPathname`, `resolveBreadcrumbs` from `lib/antd-theme.ts`.
- Produces:
  - `NAVIGATION_SECTIONS` exported from `components/EnterpriseLayout.tsx` (the 4 canonical workflow menu groups: `RINGKASAN`, `REKAYASA DATA`, `LAKEHOUSE & TATA KELOLA`, `ANALITIK & AI`).
  - Window custom event `"gaung:toggle-copilot"` dispatched from the top header bar and handled by `ChatPanel.tsx`.

- [ ] **Step 1: Write the failing test in `lib/__tests__/shell-navigation.test.ts`**

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const SHELL_FILES = [
  "components/EnterpriseLayout.tsx",
  "components/TenantSelector.tsx",
  "components/CommandPalette.tsx",
  "components/NotificationCenter.tsx",
  "app/(app)/components/ChatPanel.tsx",
  "components/Sidebar.tsx",
];

const FORBIDDEN_DARK = /#0F1117|#161922|#0d0d0c|#1a1917|#222736|theme="dark"|amber-950/i;

describe("Task 2: Hybrid App Shell, 4-Group Sidebar & Light Overlays", () => {
  it("eliminates all dark hex codes and theme='dark' from shell & overlay components", () => {
    for (const rel of SHELL_FILES) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(content, `${rel} still contains forbidden dark tokens`).not.toMatch(FORBIDDEN_DARK);
    }
  });

  it("defines the 4 canonical workflow navigation groups in EnterpriseLayout", () => {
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
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/shell-navigation.test.ts`
Expected: FAIL (`EnterpriseLayout.tsx` still contains `#0F1117`, `#161922`, `theme="dark"`, and lacks the 4 grouped navigation sections).

- [ ] **Step 3: Implement light hybrid `EnterpriseLayout.tsx` and global overlay components**

1. In [components/EnterpriseLayout.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/EnterpriseLayout.tsx):
   - Import `enterpriseLightTheme`, `isStudioPathname`, `resolveBreadcrumbs` from `@/lib/antd-theme`.
   - Build `menuItems` using Ant Design `type: "group"` sections:
     - `RINGKASAN` → `/dashboard` ("Dashboard")
     - `REKAYASA DATA` → `/sources` ("Data Sources"), `/pipelines` ("ETL Pipelines"), `/streaming` ("Streaming Monitor" with emerald processing dot)
     - `LAKEHOUSE & TATA KELOLA` → `/lakehouse` ("Lakehouse Explorer"), `/lineage` ("Data Lineage"), `/health-monitor` ("Engine Health")
     - `ANALITIK & AI` → `/dashboards` ("Visual Builder"), `/tanya-data` ("Tanya Data AI"), `/reverse-etl` ("Reverse ETL")
     - When `collapsed === true`, pass flat items without group titles so collapsed icon tooltips work cleanly; when expanded, render the 4 titled groups plus Admin `/settings` item at bottom.
   - Style `<Sider width={248} collapsedWidth={68}>` with `background: "#F4F0E8"`, `borderRight: "1px solid #EAE5DA"`, `<Menu theme="light" mode="inline" ... />`.
   - Style `<Header>` (`height: 56`, `background: "rgba(250, 248, 245, 0.9)"`, `backdropFilter: "blur(10px)"`, `borderBottom: "1px solid #EAE5DA"`):
     - Left: Breadcrumb trail from `resolveBreadcrumbs(pathname)` (`trail.join(" / ")` with last segment bold `#1C1B18` and ancestors `#857F72`).
     - Right: Search Pill (`background: "#EFECE4"`, `border: "1px solid #DDD6C7"`, `color: "#57534A"`, `<kbd>` badge `#FFFFFF`), Engine Status Pill (`DuckDB 10GB+ Aktif`, `#E6F2EE` bg, `#0D5C46` text), AI Copilot button dispatching `window.dispatchEvent(new CustomEvent("gaung:toggle-copilot"))`, Notification Bell (`#57534A`), and User Avatar (`backgroundColor: "#0D5C46"`, `color: "#FFFFFF"`).
   - Hybrid `<Content>`:
     ```tsx
     const isStudio = isStudioPathname(pathname);
     ```
     When `isStudio` is `true`, render `<Content className="studio-canvas" style={{ padding: 0, height: "calc(100vh - 56px)", overflow: "auto" }}>`. When `false`, render `<Content style={{ padding: "28px 36px", background: "#FAF8F5", minHeight: "calc(100vh - 56px)" }}><div style={{ maxWidth: 1400, margin: "0 auto" }}>{children}</div></Content>`.
2. In [components/TenantSelector.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/TenantSelector.tsx):
   - Replace `border-amber-950/40`, `bg-amber-500/10`, `text-amber-200/90` with light stone styling: `border-b border-[#EAE5DA]`, badge `bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46]`, label `text-[#857F72]`, tenant name `text-[#1C1B18] font-semibold`.
3. In [components/CommandPalette.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/CommandPalette.tsx):
   - Update modal `styles.content` to `background: "#FFFFFF"`, `border: "1px solid #DDD6C7"`, `boxShadow: "var(--shadow-elevated)"`.
   - Input text `color: "#1C1B18"`, borderBottom `1px solid #EAE5DA`, icon colors aligned to Nusantara palette (`#0D5C46`, `#8F5B14`, `#9E472A`, `#3F4E63`), item hover `hover:bg-[#E6F2EE]`, item title `#1C1B18`, footer `#857F72` with `<kbd style={{ background: "#EFECE4", color: "#1C1B18", border: "1px solid #DDD6C7" }}>`.
4. In [components/NotificationCenter.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/NotificationCenter.tsx):
   - Drawer `styles.header`: `background: "#FFFFFF", borderBottom: "1px solid #EAE5DA"`, title text `#1C1B18`, Bell icon `#0D5C46`.
   - Drawer `styles.body`: `background: "#FAF8F5", padding: "14px 16px"`.
   - Notification cards: unread `background: "#FFFFFF", border: "1px solid #BCE3D6"`, read `background: "#FFFFFF", border: "1px solid #EAE5DA"`, title `#1C1B18`, message `#57534A`, timestamp `#857F72`.
5. In [app/(app)/components/ChatPanel.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/components/ChatPanel.tsx):
   - Update `TOKENS` to Warm Light: `bg: "#FAF8F5"`, `surface: "#FFFFFF"`, `accent: "#0D5C46"`, `accentTint: "#E6F2EE"`, `border: "#EAE5DA"`, `text: "#1C1B18"`, `muted: "#57534A"`.
   - Update `renderMarkdown` `<pre>` and `<code>` inline styles to `background:#F4F0E8;color:#1C1B18;border:1px solid #EAE5DA;...`.
   - Listen to `"gaung:toggle-copilot"` on `window` in `useEffect` to toggle `setIsOpen((prev) => !prev)`, while keeping a clean subtle floating launcher button in `#0D5C46` white text.
6. In [components/Sidebar.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/Sidebar.tsx):
   - Replace any remaining dark background hex with `var(--bg-sidebar)` / `var(--text-primary)` so no legacy file fails the zero-dark audit.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/shell-navigation.test.ts`
Expected: PASS (2/2 tests).

- [ ] **Step 5: Commit Task 2**

```bash
git add components/EnterpriseLayout.tsx components/TenantSelector.tsx components/CommandPalette.tsx components/NotificationCenter.tsx "app/(app)/components/ChatPanel.tsx" components/Sidebar.tsx lib/__tests__/shell-navigation.test.ts
git commit -m "feat(ui-shell): implement 4-group Warm Stone sidebar, hybrid canvas shell, and light overlays"
```

---

### Task 3: Shared UI Primitives, Badges, Tables & Chart Theme Utilities

**Files:**
- Create: [lib/\_\_tests\_\_/ui-primitives-light.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/ui-primitives-light.test.ts)
- Modify: [components/charts.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/charts.tsx)
- Modify: [components/DataQualityBadge.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/DataQualityBadge.tsx)
- Modify: [components/AutoInsightCard.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/AutoInsightCard.tsx)
- Modify: [components/StepIcon.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/StepIcon.tsx)
- Modify: [components/ErrorToast.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/ErrorToast.tsx)
- Modify: [components/ui/table.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/ui/table.tsx)

**Interfaces:**
- Produces from `components/charts.tsx`:
  - Re-exports `GAUNG_CHART_COLORS` from `@/lib/antd-theme`
  - `CHART_TOOLTIP_STYLE`: `{ backgroundColor: "#FFFFFF", border: "1px solid #DDD6C7", borderRadius: "10px", color: "#1C1B18", boxShadow: "0 4px 12px rgba(28, 27, 24, 0.08)" }`
  - `CHART_AXIS_TICK`: `{ fill: "#57534A", fontSize: 12 }`
  - `CHART_GRID_STROKE`: `"#EAE5DA"`

- [ ] **Step 1: Write the failing test in `lib/__tests__/ui-primitives-light.test.ts`**

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { CHART_TOOLTIP_STYLE, CHART_GRID_STROKE, GAUNG_CHART_COLORS } from "../../components/charts";

const PRIMITIVE_FILES = [
  "components/DataQualityBadge.tsx",
  "components/AutoInsightCard.tsx",
  "components/StepIcon.tsx",
  "components/ErrorToast.tsx",
  "components/ui/table.tsx",
];

describe("Task 3: Shared Light UI Primitives & Chart Theme Constants", () => {
  it("exports light-calibrated Recharts styling helpers from components/charts.tsx", () => {
    expect(CHART_TOOLTIP_STYLE.backgroundColor).toBe("#FFFFFF");
    expect(CHART_GRID_STROKE).toBe("#EAE5DA");
    expect(GAUNG_CHART_COLORS[0]).toBe("#0D5C46");
  });

  it("removes all dark Tailwind -900/-950 classes and dark hexes from shared components", () => {
    const darkPattern = /-(900|950)|#[012][0-9a-fA-F]{5}/;
    for (const rel of PRIMITIVE_FILES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark classes or hex`).not.toMatch(darkPattern);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/ui-primitives-light.test.ts`
Expected: FAIL (`CHART_TOOLTIP_STYLE` not exported; `DataQualityBadge.tsx`, `AutoInsightCard.tsx`, `ui/table.tsx` contain `-900`/`-950` classes).

- [ ] **Step 3: Update shared components to Nusantara Warm Light**

1. Add `GAUNG_CHART_COLORS`, `CHART_TOOLTIP_STYLE`, `CHART_AXIS_TICK`, and `CHART_GRID_STROKE` exports to [components/charts.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/charts.tsx).
2. In [components/DataQualityBadge.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/DataQualityBadge.tsx):
   - Excellent (`≥ 90`): `bg-[#E6F2EE] text-[#0D5C46] border-[#BCE3D6]`, dot `bg-[#0D5C46]`.
   - Good (`70–89.9`): `bg-[#FCF5E3] text-[#8F5B14] border-[#EAD096]`, dot `bg-[#C4841D]`.
   - Fair (`50–69.9`): `bg-[#FDF0EB] text-[#9E472A] border-[#F3CEBF]`, dot `bg-[#B85C3A]`.
   - Poor (`< 50`): `bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]`, dot `bg-[#B42318]`.
   - Popover tooltip: `bg-white border border-[#DDD6C7] shadow-lg text-[#1C1B18]` with header border `border-[#EAE5DA]` and labels `text-[#57534A]`.
3. Inspect and convert [components/AutoInsightCard.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/AutoInsightCard.tsx), [components/StepIcon.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/StepIcon.tsx), [components/ErrorToast.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/ErrorToast.tsx), and [components/ui/table.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/ui/table.tsx) to light surfaces (`bg-white`, header `bg-[#F4F0E8]`, hover `hover:bg-[#FAF8F5]`, borders `border-[#EAE5DA]`, text `text-[#1C1B18]` / `text-[#57534A]`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/ui-primitives-light.test.ts`
Expected: PASS (2/2 tests).

- [ ] **Step 5: Commit Task 3**

```bash
git add components/charts.tsx components/DataQualityBadge.tsx components/AutoInsightCard.tsx components/StepIcon.tsx components/ErrorToast.tsx components/ui/table.tsx lib/__tests__/ui-primitives-light.test.ts
git commit -m "feat(ui-primitives): migrate badges, tables, toasts, and chart constants to Warm Light"
```

---

### Task 4: Public Landing Page, Auth Split-Screen Flows, OAuth Transition & Public/Print Views

**Files:**
- Create: [lib/\_\_tests\_\_/public-auth-light.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/public-auth-light.test.ts)
- Modify: [app/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/page.tsx)
- Modify: [app/login/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/login/page.tsx)
- Modify: [app/register/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/register/page.tsx)
- Modify: [app/forgot-password/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/forgot-password/page.tsx)
- Modify: [app/reset-password/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/reset-password/page.tsx)
- Modify: [app/api/auth/callback/google/route.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/app/api/auth/callback/google/route.ts)
- Modify: [app/share/\[token\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/share/%5Btoken%5D/page.tsx)
- Modify: [app/(app)/dashboards/\[id\]/print/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/%5Bid%5D/print/page.tsx)

**Interfaces:**
- Consumes: CSS tokens from `app/globals.css`, `GAUNG_CHART_COLORS`, `CHART_TOOLTIP_STYLE`, `CHART_GRID_STROKE` from `components/charts.tsx`.
- Produces: 100% Pure Light public & authentication experience with zero dark flashes.

- [ ] **Step 1: Write the failing test in `lib/__tests__/public-auth-light.test.ts`**

```typescript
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

const DARK_REFS = /#0d0d0c|#141412|#151412|#0F1117|#161922|rgba\(13,\s*13,\s*12|-(900|950)/i;

describe("Task 4: Public Landing, Auth Flows, OAuth Transition & Public Views", () => {
  it("contains zero dark backgrounds or dark Tailwind utilities across all public & auth files", () => {
    for (const rel of PUBLIC_AUTH_FILES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark styles`).not.toMatch(DARK_REFS);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/public-auth-light.test.ts`
Expected: FAIL (`app/page.tsx`, `app/login/page.tsx`, `app/register/page.tsx`, `app/reset-password/page.tsx`, and `app/api/auth/callback/google/route.ts` contain dark hexes/classes).

- [ ] **Step 3: Redesign Landing, Auth pages, OAuth HTML transition, Share & Print pages**

1. **[app/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/page.tsx)**:
   - Sticky top navbar with `bg-[rgba(250,248,245,0.9)] backdrop-blur-md border-b border-(--border-subtle)`, GaungNusa emblem + Newsreader brandmark, navigation links (`hover:text-(--emerald-700)`), and Deep Emerald CTA `Buka Platform`.
   - Editorial hero on `#FAF8F5` with status pill `bg-[#E6F2EE] text-[#0D5C46] border-[#BCE3D6]`, Newsreader display headline *"Data Mengalir, Insight Bergema"* (with *Insight Bergema* in italic `#0D5C46`), clean white architecture preview diagram showing **Bronze (`#FDF0EB` / `#9E472A`) → Silver (`#EEF2F6` / `#3F4E63`) → Gold (`#FCF5E3` / `#8F5B14`)**, feature bento grid on `#FFFFFF` cards, and clean Warm Stone footer (`#F4F0E8`).
2. **[app/login/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/login/page.tsx)** & **[app/register/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/register/page.tsx)**:
   - Editorial 2-column split screen on desktop (`min-h-screen grid lg:grid-cols-12 bg-[#FAF8F5]`):
     - Left Brand Panel (`lg:col-span-5 bg-[#F4F0E8] border-r border-[#EAE5DA] p-12`): GaungNusa emblem, Newsreader editorial statement *"Kedaulatan Data & Analitik Medallion dalam Satu Ruang Kerja"*, 3-tier pill highlights, and self-hosted trust badge.
     - Right Form Panel (`lg:col-span-7 flex items-center justify-center p-8`): Crisp white card (`bg-white border border-[#EAE5DA] rounded-2xl p-8 shadow-sm max-w-md w-full`), preserve all existing auth logic (Google OAuth button, demo setup modal if present, password visibility toggle, remember-me checkbox, form validation, error alerts in `#FEF3F2` / `#B42318`).
3. **[app/forgot-password/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/forgot-password/page.tsx)** & **[app/reset-password/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/reset-password/page.tsx)**:
   - Centered editorial card (`bg-white border border-[#EAE5DA]`) on `#FAF8F5` canvas with Emerald primary CTA and high-contrast labels.
4. **[app/api/auth/callback/google/route.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/app/api/auth/callback/google/route.ts#L144-L177)**:
   - Update only the inline `<style>` inside the HTML transition string: `background: #FAF8F5; color: #1C1B18;`, `.card { background: #FFFFFF; border: 1px solid #EAE5DA; box-shadow: 0 12px 32px rgba(28,27,24,0.08); }`, `.spinner { border: 3px solid #E6F2EE; border-top-color: #0D5C46; }`, `h2 { color: #0D5C46; }`, `p { color: #57534A; }` (do not alter OAuth token/session logic).
5. **[app/share/\[token\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/share/%5Btoken%5D/page.tsx)** & **[app/(app)/dashboards/\[id\]/print/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/%5Bid%5D/print/page.tsx)**:
   - Apply `GAUNG_CHART_COLORS`, `CHART_TOOLTIP_STYLE`, `CHART_GRID_STROKE`, crisp white widget containers, and `#1C1B18` typography.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/public-auth-light.test.ts`
Expected: PASS (1/1 test scanning all 8 files).

- [ ] **Step 5: Commit Task 4**

```bash
git add app/page.tsx app/login/page.tsx app/register/page.tsx app/forgot-password/page.tsx app/reset-password/page.tsx app/api/auth/callback/google/route.ts "app/share/[token]/page.tsx" "app/(app)/dashboards/[id]/print/page.tsx" lib/__tests__/public-auth-light.test.ts
git commit -m "feat(ui-public-auth): redesign landing, split-screen auth, OAuth callback, and share views in Warm Light"
```

---

### Task 5: Executive Dashboard, Data Sources & Lakehouse Explorer (`editorial` Mode Part 1)

**Files:**
- Create: [lib/\_\_tests\_\_/editorial-data-pages.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/editorial-data-pages.test.ts)
- Modify: [app/(app)/dashboard/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboard/page.tsx)
- Modify: [app/(app)/sources/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/page.tsx)
- Modify: [app/(app)/sources/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/new/page.tsx)
- Modify: [app/(app)/sources/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/%5Bid%5D/page.tsx)
- Modify: [app/(app)/sources/\[id\]/edit/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/%5Bid%5D/edit/page.tsx)
- Modify: [app/(app)/lakehouse/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lakehouse/page.tsx)
- Modify: [app/(app)/lakehouse/\[layer\]/\[table\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lakehouse/%5Blayer%5D/%5Btable%5D/page.tsx)

**Interfaces:**
- Consumes: `MEDALLION_BADGE_STYLES` from `lib/antd-theme.ts`, light `DataQualityBadge`, Ant Design light `Table`/`Tag`/`Card`, and CSS variables from `app/globals.css`.

- [ ] **Step 1: Write the failing test in `lib/__tests__/editorial-data-pages.test.ts`**

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const DATA_PAGES = [
  "app/(app)/dashboard/page.tsx",
  "app/(app)/sources/page.tsx",
  "app/(app)/sources/new/page.tsx",
  "app/(app)/sources/[id]/page.tsx",
  "app/(app)/sources/[id]/edit/page.tsx",
  "app/(app)/lakehouse/page.tsx",
  "app/(app)/lakehouse/[layer]/[table]/page.tsx",
];

const DARK_REFS = /#0F1117|#161922|#1E222D|#0d0d0c|#151412|-(900|950)/i;

describe("Task 5: Editorial Mode — Executive Dashboard, Sources & Lakehouse Pages", () => {
  it("eliminates all dark hardcoded colors and renders Medallion tier light semantics", () => {
    for (const rel of DATA_PAGES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still has dark references`).not.toMatch(DARK_REFS);
    }
    const dashSrc = fs.readFileSync(path.resolve(process.cwd(), "app/(app)/dashboard/page.tsx"), "utf-8");
    expect(dashSrc).toContain("BRONZE");
    expect(dashSrc).toContain("SILVER");
    expect(dashSrc).toContain("GOLD");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/editorial-data-pages.test.ts`
Expected: FAIL (`sources/page.tsx`, `sources/new/page.tsx`, and `lakehouse/page.tsx` contain `#161922` / `#0F1117` / `-900`/`-950` dark styles).

- [ ] **Step 3: Redesign Executive Dashboard, Data Sources (4 pages) & Lakehouse Explorer (2 pages)**

1. **[app/(app)/dashboard/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboard/page.tsx)**:
   - Editorial header: Newsreader `h1` (`color: "var(--text-primary)"`, `fontSize: "clamp(28px, 3.2vw, 38px)"`, `fontWeight: 500`) *"Selamat datang kembali, {session.name}"* + subtitle *"Pantau kesehatan lakehouse, alur Medallion ETL, dan ringkasan tata kelola data terpadu."* + quick action buttons (`+ Buat Pipeline` in `.btn.btn-primary` linking to `/pipelines/new`, `+ Sumber Data` in `.btn.btn-secondary` linking to `/sources/new`).
   - **Medallion 3-Tier Summary Strip**: 3 clean white surfaces (`bg-white border border-[#EAE5DA] rounded-xl p-5 shadow-xs`) displaying `counts.bronze`, `counts.silver`, and `counts.gold` with `badge-bronze`, `badge-silver`, and `badge-gold` pills and links directly to `/lakehouse`.
   - **Asymmetric 2-Column Workspace (`grid lg:grid-cols-12 gap-7`)**:
     - Left (`lg:col-span-8`): Recent ETL Pipelines list/table card + Recent Data Sources list card with clean `1px` dividers and hover emerald left-border indicator.
     - Right (`lg:col-span-4`): Quick **Tanya Data AI** launcher card (with sample prompt chips navigating to `/tanya-data`) + Governance & Engine summary card (links to `/lineage`, `/streaming`, `/health-monitor`).
2. **[app/(app)/sources/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/page.tsx)**, **[sources/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/new/page.tsx)**, **[sources/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/%5Bid%5D/page.tsx)**, **[sources/\[id\]/edit/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/sources/%5Bid%5D/edit/page.tsx)**:
   - Remove all `#161922`/`#0F1117`/`#1E222D` inline styles and `-900`/`-950` classes.
   - Style page titles in Newsreader `#1C1B18`, `ProTable` / AntD `Table` in crisp `#FFFFFF` container with `#F4F0E8` header, and the drag-and-drop file upload zone in `sources/new/page.tsx` with `bg-white border-2 border-dashed border-[#C7BFA9] hover:border-[#0D5C46] hover:bg-[#E6F2EE]/40`.
3. **[app/(app)/lakehouse/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lakehouse/page.tsx)** & **[lakehouse/\[layer\]/\[table\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lakehouse/%5Blayer%5D/%5Btable%5D/page.tsx)**:
   - Replace dark card/table backgrounds with `#FFFFFF`, add crisp Medallion tier filter pills (`Semua`, `Bronze`, `Silver`, `Gold`) using `MEDALLION_BADGE_STYLES`, and style the table preview & schema columns with `#F4F0E8` headers and `JetBrains Mono` column types.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/editorial-data-pages.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 5**

```bash
git add "app/(app)/dashboard/page.tsx" "app/(app)/sources/page.tsx" "app/(app)/sources/new/page.tsx" "app/(app)/sources/[id]/page.tsx" "app/(app)/sources/[id]/edit/page.tsx" "app/(app)/lakehouse/page.tsx" "app/(app)/lakehouse/[layer]/[table]/page.tsx" lib/__tests__/editorial-data-pages.test.ts
git commit -m "feat(ui-editorial): redesign executive dashboard, data sources, and lakehouse explorer in Warm Light"
```

---

### Task 6: Streaming Monitor, Engine Health, Tanya Data AI, Reverse ETL, Lists & Settings (`editorial` Mode Part 2)

**Files:**
- Create: [lib/\_\_tests\_\_/editorial-analytics-pages.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/editorial-analytics-pages.test.ts)
- Modify: [app/(app)/streaming/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/streaming/page.tsx)
- Modify: [app/(app)/health-monitor/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/health-monitor/page.tsx)
- Modify: [app/(app)/tanya-data/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/tanya-data/page.tsx)
- Modify: [app/(app)/reverse-etl/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/reverse-etl/page.tsx)
- Modify: [app/(app)/pipelines/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/page.tsx)
- Modify: [app/(app)/dashboards/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/page.tsx)
- Modify: [app/(app)/settings/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/settings/page.tsx)

**Interfaces:**
- Consumes: `GAUNG_CHART_COLORS`, `CHART_TOOLTIP_STYLE`, `CHART_AXIS_TICK`, `CHART_GRID_STROKE` from `components/charts.tsx`, light AntD components, and CSS tokens.

- [ ] **Step 1: Write the failing test in `lib/__tests__/editorial-analytics-pages.test.ts`**

```typescript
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

const DARK_REFS = /#0F1117|#161922|#1E222D|#0d0d0c|#151412|-(900|950)/i;

describe("Task 6: Editorial Mode — Streaming, Health, Tanya Data AI, Reverse ETL & Settings", () => {
  it("eliminates all dark colors across real-time, AI, governance, and list views", () => {
    for (const rel of ANALYTICS_PAGES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      expect(src, `${rel} still contains dark references`).not.toMatch(DARK_REFS);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/editorial-analytics-pages.test.ts`
Expected: FAIL (`streaming/page.tsx` has 9 dark refs, `health-monitor/page.tsx` has 6, `tanya-data/page.tsx` has 8, `pipelines/page.tsx` has 3).

- [ ] **Step 3: Convert all 7 pages to Nusantara Editorial Warm Light**

1. **[app/(app)/streaming/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/streaming/page.tsx)**:
   - Replace all `#161922` / `#0F1117` Card & ticker styles with crisp `#FFFFFF` cards (`border: "1px solid #EAE5DA"`), throughput `AreaChart` in `#0D5C46` stroke with `#E6F2EE` fill gradient, and Live Event JSON feed in warm paper code surface (`background: "#F4F0E8"`, `color: "#1C1B18"`, `border: "1px solid #EAE5DA"`).
2. **[app/(app)/health-monitor/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/health-monitor/page.tsx)**:
   - Replace all dark card styles with `#FFFFFF` surfaces, emerald `#0D5C46` healthy badges, burnished gold `#8F5B14` spill metrics, and clean AntD `Progress` bars.
3. **[app/(app)/tanya-data/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/tanya-data/page.tsx)**:
   - Style as an **Editorial AI Data Notebook** (inspired by Hex / Claude): warm white prompt box (`#FFFFFF`, focus border `#0D5C46`), suggestion chips (`bg-[#F4F0E8] hover:bg-[#E6F2EE] text-[#1C1B18]`), executive narrative banner (`bg-[#E6F2EE]/60 border-l-4 border-[#0D5C46] text-[#1C1B18]`), Recharts visualizer using `GAUNG_CHART_COLORS` & `CHART_TOOLTIP_STYLE`, and generated SQL drawer/block in `#F4F0E8` monospace.
4. **[app/(app)/reverse-etl/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/reverse-etl/page.tsx)**, **[pipelines/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/page.tsx)**, **[dashboards/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/page.tsx)**, **[settings/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/settings/page.tsx)**:
   - Ensure consistent Newsreader editorial page headers, `#FFFFFF` table/card surfaces, `#F4F0E8` table headers, and high-contrast status pills.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/editorial-analytics-pages.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 6**

```bash
git add "app/(app)/streaming/page.tsx" "app/(app)/health-monitor/page.tsx" "app/(app)/tanya-data/page.tsx" "app/(app)/reverse-etl/page.tsx" "app/(app)/pipelines/page.tsx" "app/(app)/dashboards/page.tsx" "app/(app)/settings/page.tsx" lib/__tests__/editorial-analytics-pages.test.ts
git commit -m "feat(ui-analytics): redesign streaming, health monitor, Tanya Data AI, Reverse ETL, and settings in Warm Light"
```

---

### Task 7: Studio Canvas Mode — Modular Visual Pipeline Designer, Data Lineage DAG & Visual Dashboard Builder

**Files:**
- Create: [components/pipeline/StudioHeaderBar.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/pipeline/StudioHeaderBar.tsx)
- Create: [components/pipeline/StudioStepCard.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/pipeline/StudioStepCard.tsx)
- Create: [lib/\_\_tests\_\_/studio-canvas-light.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/studio-canvas-light.test.ts)
- Modify: [app/(app)/pipelines/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/new/page.tsx)
- Modify: [app/(app)/pipelines/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/%5Bid%5D/page.tsx)
- Modify: [app/(app)/lineage/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lineage/page.tsx)
- Modify: [app/(app)/dashboards/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/new/page.tsx)
- Modify: [app/(app)/dashboards/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/%5Bid%5D/page.tsx)

**Interfaces:**
- Produces:
  - `StudioHeaderBar`: Reusable top studio toolbar (`52px`, `#FFFFFF` bg, `border-b border-[#EAE5DA]`) displaying editable/static title in Newsreader, status pill, Medallion tier indicator, and primary action buttons.
  - `StudioStepCard`: Crisp white node card (`#FFFFFF`, selected border `2px solid #0D5C46` + ring `#E6F2EE`, default border `1px solid #DDD6C7`) with Medallion tier header badge (`BRONZE` / `SILVER` / `GOLD` / operator category) used by the Pipeline Studio canvas.

- [ ] **Step 1: Write the failing test in `lib/__tests__/studio-canvas-light.test.ts`**

```typescript
// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const STUDIO_FILES = [
  "components/pipeline/StudioHeaderBar.tsx",
  "components/pipeline/StudioStepCard.tsx",
  "app/(app)/pipelines/new/page.tsx",
  "app/(app)/pipelines/[id]/page.tsx",
  "app/(app)/lineage/page.tsx",
  "app/(app)/dashboards/new/page.tsx",
  "app/(app)/dashboards/[id]/page.tsx",
];

const DARK_REFS = /#0F1117|#161922|#1E222D|#0d0d0c|#151412|#1a1917|-(900|950)/i;

describe("Task 7: Studio Canvas Mode — Pipeline Designer, Lineage DAG & Visual Builder", () => {
  it("creates modular pipeline studio components and eliminates all dark refs across studio pages", () => {
    for (const rel of STUDIO_FILES) {
      const fullPath = path.resolve(process.cwd(), rel);
      expect(fs.existsSync(fullPath), `${rel} must exist`).toBe(true);
      const src = fs.readFileSync(fullPath, "utf-8");
      expect(src, `${rel} still contains dark styles`).not.toMatch(DARK_REFS);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/__tests__/studio-canvas-light.test.ts`
Expected: FAIL (`StudioHeaderBar.tsx` does not exist yet; `pipelines/new/page.tsx` has 41 dark references, `lineage/page.tsx` has 5, `dashboards/new/page.tsx` has 2).

- [ ] **Step 3: Extract Pipeline Studio components and migrate all 5 Studio pages to Dotted Light Canvas**

1. Create [components/pipeline/StudioHeaderBar.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/pipeline/StudioHeaderBar.tsx) and [components/pipeline/StudioStepCard.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/components/pipeline/StudioStepCard.tsx) following the approved Slide 2 Studio Canvas design (crisp `#FFFFFF` node cards, `MEDALLION_BADGE_STYLES` badges, `#0D5C46` selection highlight & connection arrows).
2. Refactor [app/(app)/pipelines/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/new/page.tsx) and [app/(app)/pipelines/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/pipelines/%5Bid%5D/page.tsx):
   - Integrate `StudioHeaderBar` and `StudioStepCard`.
   - Convert all 41 dark color occurrences to light studio tokens (`studio-canvas` dotted white center area, right inspector panel on `#FAF8F5` with `border-l border-[#EAE5DA]`, formula/SQL inputs on `#FFFFFF` / `#F4F0E8`, and Quarantine Bad-Rows banner in warm terracotta `bg-[#FDF0EB] border-[#F3CEBF] text-[#9E472A]`), preserving 100% of step configuration logic (Fuzzy Join, Field Mapping, Safe Cast, Coalesce, ML Forecast/Anomaly, Quarantine download).
3. Update [app/(app)/lineage/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/lineage/page.tsx):
   - Render table & column-level DAG nodes on `.studio-canvas` with Bronze (`#FDF0EB`), Silver (`#EEF2F6`), and Gold (`#FCF5E3`) column headers, `#0D5C46` active lineage edges, `#C7BFA9` inactive edges, and a `#FAF8F5` right-side Impact Analysis inspector.
4. Update [app/(app)/dashboards/new/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/new/page.tsx) and [app/(app)/dashboards/\[id\]/page.tsx](file:///e:/Project/gaungnusa-2026/gaungnusa/app/(app)/dashboards/%5Bid%5D/page.tsx):
   - Use `.studio-canvas` for the `react-grid-layout` grid workspace, crisp `#FFFFFF` widget cards, `GAUNG_CHART_COLORS` & `CHART_TOOLTIP_STYLE` for all Recharts series, and `#FAF8F5` widget configuration sidebar.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/__tests__/studio-canvas-light.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 7**

```bash
git add components/pipeline/StudioHeaderBar.tsx components/pipeline/StudioStepCard.tsx "app/(app)/pipelines/new/page.tsx" "app/(app)/pipelines/[id]/page.tsx" "app/(app)/lineage/page.tsx" "app/(app)/dashboards/new/page.tsx" "app/(app)/dashboards/[id]/page.tsx" lib/__tests__/studio-canvas-light.test.ts
git commit -m "feat(ui-studio): modularize pipeline designer and migrate lineage and visual builder to light studio canvas"
```

---

### Task 8: Repository-Wide Zero-Dark Regression Guard, Production Build & Browser Visual Verification

**Files:**
- Create: [lib/\_\_tests\_\_/zero-dark-audit.test.ts](file:///e:/Project/gaungnusa-2026/gaungnusa/lib/__tests__/zero-dark-audit.test.ts)
- Modify (if any residual hex found): any remaining UI file surfaced by the repository-wide scanner

**Interfaces:**
- Produces: Permanent automated CI/Vitest guard preventing any dark mode regressions across the entire UI codebase.

- [ ] **Step 1: Write the repository-wide audit test in `lib/__tests__/zero-dark-audit.test.ts`**

```typescript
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
  /darkAlgorithm/,
  /theme="dark"/,
  /className="dark"/,
  /\bbg-(?:slate|zinc|neutral|gray|stone|emerald|amber|rose)-(?:900|950)\b/,
];

describe("Task 8: Repository-Wide 100% Pure Light UI Audit", () => {
  it("verifies zero dark theme remnants across all app/, components/, and lib/antd-theme.ts files", () => {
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
```

- [ ] **Step 2: Run the full Vitest suite and fix any residual violation**

Run: `npx vitest run`
Expected: PASS across ALL test suites (`zero-dark-audit` + all 12 test files = 100% green).

- [ ] **Step 3: Run Production Next.js Build Verification**

Run: `npm run build`
Expected: Exit code `0` — TypeScript check and Next.js 16 production bundle compilation succeed cleanly across all 26 pages and 47 API routes.

- [ ] **Step 4: Perform Live Browser Visual Verification (`browser-testing` skill)**

Start dev/prod server (`npm run dev` or `npm run start` on port `3006`) and visually verify in Chrome via the `browser` subagent:
1. `/` (Public Landing Page — Warm Alabaster `#FAF8F5`, serif headline, Deep Emerald CTAs)
2. `/login` (Split-screen Warm Stone `#F4F0E8` + White Form `#FFFFFF`)
3. `/dashboard` (4-section Sidebar, 56px Alabaster top bar with Breadcrumbs & `Ctrl+K`, Medallion 3-tier summary strip)
4. `/pipelines/new` & `/lineage` (Full-height dotted white `studio-canvas` + Right Inspector Panel)
5. `/streaming` & `/tanya-data` (Light charts, `#F4F0E8` code/ticker blocks, WCAG AA contrast check)

- [ ] **Step 5: Commit Task 8**

```bash
git add lib/__tests__/zero-dark-audit.test.ts
git commit -m "test(ui-audit): add repository-wide zero-dark regression guard and verify production build"
```
