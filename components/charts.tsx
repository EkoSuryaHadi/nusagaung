"use client";

export { GAUNG_CHART_COLORS } from "@/lib/antd-theme";

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: "#FFFFFF",
  border: "1px solid #DDD6C7",
  borderRadius: "10px",
  color: "#1C1B18",
  boxShadow: "0 4px 12px rgba(28, 27, 24, 0.08)",
} as const;

export const CHART_AXIS_TICK = {
  fill: "#57534A",
  fontSize: 12,
} as const;

export const CHART_GRID_STROKE = "#EAE5DA" as const;

/**
 * Direct Recharts exports (instead of wrapping subcomponents in next/dynamic).
 * Recharts inspects child components by displayName/type (especially <Cell>, <Tooltip>, <Legend>);
 * wrapping <Cell> in next/dynamic breaks per-slice and per-bar coloring.
 */
export {
  LabelList,
  Treemap,
  ScatterChart,
  Scatter,
  ZAxis,
  ReferenceLine,
  BarChart,
  ComposedChart,
  Bar,
  PieChart,
  Pie,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
  ResponsiveContainer,
} from "recharts";
