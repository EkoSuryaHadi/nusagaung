import { ThemeConfig, theme } from "antd";

export const enterpriseDarkTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: "#D4A853", // Warm Gold GaungNusa
    colorInfo: "#60A5FA",
    colorSuccess: "#34D399",
    colorWarning: "#FBBF24",
    colorError: "#F87171",
    colorBgBase: "#0F1117",
    colorBgContainer: "#161922",
    colorBgElevated: "#1E222D",
    colorBorder: "rgba(212, 168, 83, 0.15)",
    borderRadius: 6,
    fontFamily: "var(--font-body), -apple-system, BlinkMacSystemFont, sans-serif",
  },
  components: {
    Menu: {
      darkItemBg: "#161922",
      darkItemSelectedBg: "rgba(212, 168, 83, 0.12)",
      darkItemSelectedColor: "#D4A853",
    },
    Table: {
      colorBgContainer: "#161922",
      headerBg: "#1A1E29",
    },
  },
};
