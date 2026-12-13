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
  { match: (p) => p.endsWith("/print") && p.startsWith("/dashboards/"), group: "Analitik & AI", trail: () => ["Analitik & AI", "Visual Builder", "Cetak Laporan"] },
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
    colorTextTertiary: "#6E685C",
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
      groupTitleColor: "#6E685C",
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

export const enterpriseDarkTheme = enterpriseLightTheme;
