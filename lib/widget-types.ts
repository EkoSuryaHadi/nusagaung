/**
 * Single source of truth for dashboard widget types (client and server safe).
 *
 * To add a widget:
 *  1. add its type below (analytic widgets go in ANALYTIC_WIDGET_TYPES)
 *  2. add its query in lib/dashboard-query.ts
 *  3. register its renderer in components/dashboard/widget-registry.ts (component in widgets/)
 *  4. add label, icon and size in dashboards/new/_components/constants.ts
 *  5. add its settings in AnalyticConfigFields.tsx
 */
export const ANALYTIC_WIDGET_TYPES = ["HISTOGRAM", "PIVOT", "SCATTER", "WATERFALL", "TREEMAP", "BOXPLOT"] as const;

export type AnalyticWidgetType = (typeof ANALYTIC_WIDGET_TYPES)[number];

export type WidgetType =
  | "LINE"
  | "BAR"
  | "PIE"
  | "AREA"
  | "KPI"
  | "TABLE"
  | "TEXT"
  | "COMBO"
  | "GAUGE"
  | AnalyticWidgetType;

export function isAnalyticType(type: string): type is AnalyticWidgetType {
  return (ANALYTIC_WIDGET_TYPES as readonly string[]).includes(type);
}

/** Counts different values in a column. Not additive, so only these widgets offer it. */
export const DISTINCT_AGG = "COUNT_DISTINCT";

export function supportsDistinctCount(type: string): boolean {
  return ["KPI", "GAUGE", "BAR", "LINE", "AREA", "PIE"].includes(type);
}
