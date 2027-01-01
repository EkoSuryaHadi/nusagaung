import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import type { GeneratedWidgetSpec } from "@/lib/ai/viz/dashboard-generator";
import { packDashboardRows } from "@/lib/dashboard-layout";
import type { WidgetType } from "@/lib/widget-types";
import { metricsByImportance, type AnalysisPlan, type ColumnPlan } from "./plan";
import { VESSEL } from "./vessel-fuel";

/** Step 4: turn the plan into widgets. */

interface Family {
  label: string;
  members: ColumnPlan[];
}

/** Engine 1 and engine 2 belong in one chart. */
function families(metrics: ColumnPlan[]): Family[] {
  const groups = new Map<string, ColumnPlan[]>();
  for (const m of metrics) {
    const key = `${m.source.replace(/\d+/g, "#")}|${m.unit ?? ""}|${m.transform ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups.values()].map((all) => {
    const members = all.slice(0, 4).sort((a, b) => a.source.localeCompare(b.source, "id", { numeric: true }));
    const label = members.length > 1 ? members[0].label.replace(/\s*\d+\b/g, "").trim() : members[0].label;
    return { label: label || members[0].label, members };
  });
}

/** Finest grouping that stays under the 200 points a chart can draw. */
function granularity(spanHours: number | undefined, bars: boolean): string {
  if (!spanHours) return "auto";
  if (spanHours <= 3) return "minute";
  if (spanHours <= (bars ? 48 : 190)) return "hour";
  return spanHours <= 24 * (bars ? 60 : 190) ? "day" : "month";
}
const PER: Record<string, string> = { minute: "per menit", hour: "per jam", day: "per hari", month: "per bulan" };

export function buildAnalystDashboard(dataSource: string, plan: AnalysisPlan, results: string[]): GeneratedWidgetSpec[] {
  const time = plan.columns.find((c) => c.role === "time")?.name;
  const device = plan.columns.find((c) => c.role === "device")?.name;
  const metrics = metricsByImportance(plan);
  if (!time || metrics.length === 0) return [];

  const widgets: GeneratedWidgetSpec[] = [];
  const add = (type: WidgetType, title: string, gridW: number, gridH: number, config: Record<string, unknown>) =>
    widgets.push({ type, title: title.slice(0, 80), gridX: 0, gridY: 0, gridW, gridH, config: { ...(type === "TEXT" ? {} : { dataSource }), ...config } });
  const format = (m: ColumnPlan) => ({ numberFormat: "standard", ...(m.unit ? { suffix: ` ${m.unit}` } : {}) });
  const color = (i: number) => GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length];

  const groups = families(metrics);
  const totals = groups.filter((g) => g.members[0].aggregation === "SUM");
  const gauges = groups.filter((g) => g.members[0].aggregation === "AVG");

  const kpis = [...totals.flatMap((g) => g.members), ...gauges.flatMap((g) => g.members)]
    .filter((m) => m.importance >= 20)
    .slice(0, 4);
  kpis.forEach((m, i) =>
    add("KPI", `${m.aggregation === "SUM" ? "Total" : "Rata-rata"} ${m.label}`, 3, 2, {
      kpiField: m.name,
      aggregation: m.aggregation,
      color: color(i),
      ...format(m),
      decimals: m.unit === "rpm" || m.aggregation === "SUM" ? 0 : 1,
    })
  );

  const chart = (group: Family, i: number, width: number) => {
    const { members, label } = group;
    const sum = members[0].aggregation === "SUM";
    const step = granularity(plan.spanHours, sum);
    const fields = members.map((m) => m.name);
    add(sum ? (members.length > 1 ? "BAR" : "AREA") : "LINE", [sum ? "" : "Rata-rata", label, PER[step] ?? ""].filter(Boolean).join(" "), width, 4, {
      xField: time,
      yField: fields[0],
      yFields: fields,
      seriesLabels: Object.fromEntries(members.map((m) => [m.name, m.label])),
      aggregation: members[0].aggregation,
      dateGranularity: step,
      sortField: "name",
      sortDir: "ASC",
      color: color(i),
      ...format(members[0]),
    });
  };

  const [mainTotal, ...otherTotals] = totals.filter((g) => g.members[0].importance >= 20);
  const lines = gauges.filter((g) => g.members[0].importance >= 20);
  if (mainTotal) chart(mainTotal, 0, 7);
  else if (lines.length > 0) chart(lines.shift()!, 0, 7);
  add("TEXT", "Hasil analisis", 5, 4, { content: results.map((r) => `- ${r}`).join("\n"), color: color(0) });
  lines.slice(0, 2).forEach((g, i) => chart(g, i + 1, 6));

  const main = metrics[0];
  if (device) {
    add("BAR", `${main.label} per ${plan.columns.find((c) => c.role === "device")!.label}`, 6, 4, {
      xField: device,
      yField: main.name,
      yFields: [main.name],
      seriesLabels: { [main.name]: main.label },
      aggregation: main.aggregation,
      sortField: "value",
      sortDir: "DESC",
      limit: 15,
      orientation: "horizontal",
      color: color(3),
      ...format(main),
    });
  }
  // The vessel total has its own KPI; per day it would only repeat the chart per engine.
  const extra = [...otherTotals, ...lines.slice(2)].filter((g) => g.members[0].source !== VESSEL.total);
  extra.slice(0, device ? 1 : 2).forEach((g, i) => chart(g, i + 4, 6));

  // Fuel per engine, broken down by RPM band and by voyage.
  const engines = totals.find((g) => g.members[0].unit === "L")?.members ?? [];
  for (const [source, title] of [[VESSEL.band, "BBM per rentang RPM"], [VESSEL.voyage, "BBM per pelayaran"]]) {
    const by = plan.columns.find((c) => c.source === source);
    if (!by || engines.length === 0) continue;
    add("BAR", title, 6, 4, {
      xField: by.name,
      yField: engines[0].name,
      yFields: engines.map((m) => m.name),
      seriesLabels: Object.fromEntries(engines.map((m) => [m.name, m.label])),
      aggregation: "SUM",
      sortField: "name",
      sortDir: "ASC",
      color: color(3),
      ...format(engines[0]),
    });
  }

  add("TABLE", "Detail data", 12, 4, { limit: 50, sortField: time, sortDir: "DESC" });
  return packDashboardRows(widgets);
}
