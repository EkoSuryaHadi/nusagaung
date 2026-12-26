import { createElement, type ComponentType } from "react";
import dynamic from "next/dynamic";
import type { WidgetType } from "@/lib/widget-types";
import type { WidgetProps } from "./widgets/shared";
import TableWidget from "./widgets/TableWidget";
import TextWidget from "./widgets/TextWidget";
import PieWidget from "./widgets/PieWidget";
import TreemapWidget from "./widgets/TreemapWidget";
import { GaugeWidget, KpiWidget } from "./widgets/KpiWidgets";
import { AreaWidget, BarWidget, ComboWidget, LineWidget } from "./widgets/CartesianWidgets";
import { HistogramWidget, PivotWidget, ScatterWidget, WaterfallWidget } from "./AnalyticWidgets";

// ECharts is only downloaded by dashboards that contain one of these widgets.
const loadBoxplot = () => import("./widgets/BoxplotWidget");
const BoxplotWidget = dynamic<WidgetProps>(loadBoxplot, {
  ssr: false,
  loading: () => createElement("div", { className: "skeleton w-full h-full min-h-35" }),
});

/** Resolves once on-demand widget code is loaded, so printing does not capture placeholders. */
export async function preloadWidgets(types: string[]): Promise<void> {
  if (types.includes("BOXPLOT")) await loadBoxplot();
}

export interface WidgetDefinition {
  component: ComponentType<WidgetProps>;
  /** shown while no data source is configured */
  sourceHint?: string;
  /** show the shared "no data" hint instead of rendering with zero rows */
  needsRows?: boolean;
  /** charts that measure the DOM must not render on the server */
  clientOnly?: boolean;
}

const HINT = "Pilih sumber data & kolom";
const chart = (component: ComponentType<WidgetProps>): WidgetDefinition => ({
  component,
  sourceHint: HINT,
  needsRows: true,
  clientOnly: true,
});
const analytic = (component: ComponentType<WidgetProps>): WidgetDefinition => ({
  component,
  sourceHint: HINT,
  clientOnly: true,
});

/**
 * Every widget type maps to one entry; TypeScript fails the build if one is missing.
 *
 * To back a widget with another library, write a component taking WidgetProps and
 * point its entry here (BOXPLOT uses ECharts). If the library is large, load it with
 * next/dynamic and add it to preloadWidgets above, which the print page awaits.
 */
export const WIDGETS: Record<WidgetType, WidgetDefinition> = {
  KPI: { component: KpiWidget, sourceHint: HINT },
  GAUGE: { component: GaugeWidget, sourceHint: "Pilih sumber data, kolom metrik & target" },
  TEXT: { component: TextWidget },
  TABLE: chart(TableWidget),
  BAR: chart(BarWidget),
  LINE: chart(LineWidget),
  AREA: chart(AreaWidget),
  PIE: chart(PieWidget),
  COMBO: chart(ComboWidget),
  HISTOGRAM: analytic(HistogramWidget),
  PIVOT: analytic(PivotWidget),
  SCATTER: analytic(ScatterWidget),
  WATERFALL: analytic(WaterfallWidget),
  TREEMAP: analytic(TreemapWidget),
  BOXPLOT: analytic(BoxplotWidget),
};
