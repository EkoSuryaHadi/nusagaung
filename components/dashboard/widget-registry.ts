import type { ComponentType } from "react";
import type { WidgetType } from "@/lib/widget-types";
import type { WidgetProps } from "./widgets/shared";
import TableWidget from "./widgets/TableWidget";
import TextWidget from "./widgets/TextWidget";
import PieWidget from "./widgets/PieWidget";
import TreemapWidget from "./widgets/TreemapWidget";
import { GaugeWidget, KpiWidget } from "./widgets/KpiWidgets";
import { AreaWidget, BarWidget, ComboWidget, LineWidget } from "./widgets/CartesianWidgets";
import { HistogramWidget, PivotWidget, ScatterWidget, WaterfallWidget } from "./AnalyticWidgets";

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
 * To back a widget with another library (e.g. ECharts), write a component taking
 * WidgetProps and point its entry here. If the library is large, wrap it in
 * next/dynamic, and make the print page wait for it before calling window.print().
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
};
