import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import { detectTableDomain, getSensorRangeRule } from "@/lib/data-quality";
import {
  chooseDateGranularity,
  chooseDefaultAggregation,
  type GeneratedWidgetSpec,
  type VisualDataProfile,
} from "@/lib/ai-dashboard-generator";
import {
  isCategoryColumn,
  isDateColumn,
  isNumericColumn,
  rankCategoryColumns,
  type SchemaCol,
} from "@/lib/ai-column-match";
import { flowLayout } from "@/lib/dashboard-layout";

export type TemplateCategory = "IOT" | "SALES" | "QUALITY" | "CUSTOM";
export type SlotKind = "date" | "category" | "numeric";

export interface PresetSlotDef {
  key: string;
  kind: SlotKind;
  required: boolean;
  label: string;
}

export interface PresetWidgetTemplate {
  type: GeneratedWidgetSpec["type"];
  title: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  /** References slot keys (e.g. "$time", "$metric1", "$device") instead of concrete column names. */
  slotConfig: Record<string, unknown>;
}

export interface DashboardPresetSpec {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  isBuiltin: true;
  slots: PresetSlotDef[];
  widgets: PresetWidgetTemplate[];
}

export interface PresetBindingResult {
  compatible: boolean;
  missingSlots: string[];
  boundSlots: Record<string, string>;
  widgets: GeneratedWidgetSpec[];
}

export const BUILTIN_PRESETS: DashboardPresetSpec[] = [
  {
    id: "preset-iot-monitoring",
    name: "IoT Monitoring",
    description:
      "KPI AVG & MAX sensor, Combo tren per jam, Gauge ambang batas, ranking device, Donut status, dan log telemetri.",
    category: "IOT",
    isBuiltin: true,
    slots: [
      { key: "time", kind: "date", required: true, label: "kolom waktu" },
      { key: "device", kind: "category", required: false, label: "kolom device/sensor" },
      { key: "metric1", kind: "numeric", required: true, label: "metrik sensor utama" },
      { key: "metric2", kind: "numeric", required: false, label: "metrik sensor kedua" },
      { key: "status", kind: "category", required: false, label: "kolom status" },
    ],
    widgets: [
      {
        type: "KPI",
        title: "Total Pembacaan",
        gridX: 0,
        gridY: 0,
        gridW: 3,
        gridH: 2,
        slotConfig: { kpiField: "COUNT(*)", aggregation: "COUNT", numberFormat: "compact", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "KPI",
        title: "Rata-rata $metric1",
        gridX: 3,
        gridY: 0,
        gridW: 3,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "AVG", numberFormat: "standard", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "KPI",
        title: "Puncak (MAX) $metric1",
        gridX: 6,
        gridY: 0,
        gridW: 3,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "MAX", numberFormat: "standard", color: GAUNG_CHART_COLORS[2] },
      },
      {
        type: "GAUGE",
        title: "Monitor $metric1",
        gridX: 9,
        gridY: 0,
        gridW: 3,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "AVG", numberFormat: "standard", color: GAUNG_CHART_COLORS[1] },
      },
      {
        type: "COMBO",
        title: "Tren $metric1 & $metric2",
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        slotConfig: {
          xField: "$time",
          yField: "$metric1",
          yFields: ["$metric1", "$metric2"],
          aggregation: "AVG",
          dateGranularity: "hour",
          numberFormat: "standard",
          color: GAUNG_CHART_COLORS[0],
        },
      },
      {
        type: "PIE",
        title: "Proporsi per $status",
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        slotConfig: { xField: "$status", yField: "COUNT(*)", aggregation: "COUNT", donut: true, numberFormat: "compact", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "BAR",
        title: "Ranking $device",
        gridX: 0,
        gridY: 6,
        gridW: 5,
        gridH: 4,
        slotConfig: {
          xField: "$device",
          yField: "$metric1",
          aggregation: "AVG",
          orientation: "horizontal",
          sortField: "value",
          sortDir: "DESC",
          numberFormat: "standard",
          color: GAUNG_CHART_COLORS[1],
        },
      },
      {
        type: "TABLE",
        title: "Log Telemetri Terbaru",
        gridX: 5,
        gridY: 6,
        gridW: 7,
        gridH: 4,
        slotConfig: { limit: 50 },
      },
    ],
  },
  {
    id: "preset-sales-executive",
    name: "Sales Executive",
    description:
      "KPI total omzet (Rp), rata-rata transaksi, Area tren bulanan, Bar horizontal top produk/region, dan Donut komposisi.",
    category: "SALES",
    isBuiltin: true,
    slots: [
      { key: "time", kind: "date", required: false, label: "kolom tanggal" },
      { key: "category", kind: "category", required: true, label: "kolom kategori/region" },
      { key: "metric1", kind: "numeric", required: true, label: "kolom nilai/omzet" },
      { key: "metric2", kind: "numeric", required: false, label: "kolom metrik kedua" },
    ],
    widgets: [
      {
        type: "KPI",
        title: "Total Transaksi",
        gridX: 0,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: { kpiField: "COUNT(*)", aggregation: "COUNT", numberFormat: "compact", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "KPI",
        title: "Total $metric1",
        gridX: 4,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "SUM", numberFormat: "currency_idr", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "KPI",
        title: "Rata-rata $metric1",
        gridX: 8,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "AVG", numberFormat: "currency_idr", color: GAUNG_CHART_COLORS[1] },
      },
      {
        type: "AREA",
        title: "Tren $metric1",
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        slotConfig: {
          xField: "$time",
          yField: "$metric1",
          aggregation: "SUM",
          dateGranularity: "month",
          numberFormat: "currency_idr",
          color: GAUNG_CHART_COLORS[0],
        },
      },
      {
        type: "PIE",
        title: "Komposisi $category",
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        slotConfig: {
          xField: "$category",
          yField: "$metric1",
          aggregation: "SUM",
          donut: true,
          numberFormat: "currency_idr",
          color: GAUNG_CHART_COLORS[2],
        },
      },
      {
        type: "BAR",
        title: "Top $category",
        gridX: 0,
        gridY: 6,
        gridW: 6,
        gridH: 4,
        slotConfig: {
          xField: "$category",
          yField: "$metric1",
          aggregation: "SUM",
          orientation: "horizontal",
          sortField: "value",
          sortDir: "DESC",
          limit: 10,
          numberFormat: "currency_idr",
          color: GAUNG_CHART_COLORS[1],
        },
      },
      {
        type: "TABLE",
        title: "Detail Penjualan",
        gridX: 6,
        gridY: 6,
        gridW: 6,
        gridH: 4,
        slotConfig: { limit: 50 },
      },
    ],
  },
  {
    id: "preset-quality-audit",
    name: "Quality Audit",
    description:
      "KPI total baris, Bar volume ingest harian, distribusi kategori utama, dan tabel detail baris untuk audit kualitas.",
    category: "QUALITY",
    isBuiltin: true,
    slots: [
      { key: "time", kind: "date", required: false, label: "kolom waktu" },
      { key: "category", kind: "category", required: false, label: "kolom status/kategori" },
      { key: "metric1", kind: "numeric", required: false, label: "kolom metrik" },
    ],
    widgets: [
      {
        type: "KPI",
        title: "Total Baris Tercatat",
        gridX: 0,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: { kpiField: "COUNT(*)", aggregation: "COUNT", numberFormat: "compact", color: GAUNG_CHART_COLORS[0] },
      },
      {
        type: "KPI",
        title: "Rata-rata $metric1",
        gridX: 4,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: { kpiField: "$metric1", aggregation: "AVG", numberFormat: "standard", color: GAUNG_CHART_COLORS[1] },
      },
      {
        type: "TEXT",
        title: "Catatan Audit",
        gridX: 8,
        gridY: 0,
        gridW: 4,
        gridH: 2,
        slotConfig: {
          content:
            "## Quality Audit\n- Pantau volume ingest harian dan sebaran kategori.\n- Baris karantina tersedia di tab Lakehouse → Bronze → Ke Silver.",
          color: GAUNG_CHART_COLORS[0],
        },
      },
      {
        type: "BAR",
        title: "Volume Baris per Hari",
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        slotConfig: {
          xField: "$time",
          yField: "COUNT(*)",
          aggregation: "COUNT",
          dateGranularity: "day",
          numberFormat: "compact",
          color: GAUNG_CHART_COLORS[0],
        },
      },
      {
        type: "PIE",
        title: "Sebaran $category",
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        slotConfig: {
          xField: "$category",
          yField: "COUNT(*)",
          aggregation: "COUNT",
          donut: true,
          numberFormat: "compact",
          color: GAUNG_CHART_COLORS[2],
        },
      },
      {
        type: "TABLE",
        title: "Sampel Baris Audit",
        gridX: 0,
        gridY: 6,
        gridW: 12,
        gridH: 4,
        slotConfig: { limit: 100 },
      },
    ],
  },
];

function humanize(col: string): string {
  return col.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveSlotToken(token: unknown, bound: Record<string, string>): string | null {
  if (typeof token !== "string") return null;
  if (!token.startsWith("$")) return token;
  const key = token.slice(1);
  return bound[key] ?? null;
}

/**
 * Bind a slot-based preset to a real table schema.
 * Unmet required slots mark the preset as incompatible and list what is missing.
 */
export function bindPresetToTable(
  preset: DashboardPresetSpec,
  columns: SchemaCol[],
  dataSource: string,
  profile?: VisualDataProfile
): PresetBindingResult {
  const detected = detectTableDomain(columns);
  const statsMap = profile?.columnStats;
  const dateCols = columns.filter((c) => isDateColumn(c, statsMap?.[c.name]));
  const catCols = rankCategoryColumns(columns, statsMap);
  const numCols = columns.filter((c) => isNumericColumn(c, statsMap?.[c.name]));

  const bound: Record<string, string> = {};
  const missingSlots: string[] = [];
  const usedNum = new Set<string>();
  const usedCat = new Set<string>();

  for (const slot of preset.slots) {
    let pick: string | undefined;
    if (slot.kind === "date") {
      pick = detected.timestampCol || dateCols[0]?.name;
    } else if (slot.kind === "numeric") {
      if (slot.key === "metric1") {
        pick = detected.sensorCols[0] || numCols.find((c) => !/^(id|.*_id)$/i.test(c.name))?.name || numCols[0]?.name;
      } else {
        pick =
          detected.sensorCols.find((s) => !usedNum.has(s)) ||
          numCols.find((c) => !usedNum.has(c.name) && !/^(id|.*_id)$/i.test(c.name))?.name;
      }
      if (pick) usedNum.add(pick);
    } else if (slot.kind === "category") {
      if (slot.key === "device") {
        pick = detected.deviceCol || catCols.find((c) => !usedCat.has(c.name))?.name;
      } else if (slot.key === "status") {
        pick =
          catCols.find((c) => /status|state|alert|severity|mode|zone|region/i.test(c.name) && !usedCat.has(c.name))?.name ||
          catCols.find((c) => !usedCat.has(c.name))?.name ||
          catCols[0]?.name;
      } else {
        pick =
          catCols.find((c) => !usedCat.has(c.name) && !/^(id)$/i.test(c.name))?.name ||
          catCols[0]?.name;
      }
      if (pick) usedCat.add(pick);
    }

    if (pick) {
      bound[slot.key] = pick;
    } else if (slot.required) {
      missingSlots.push(slot.label);
    }
  }

  if (missingSlots.length > 0) {
    return { compatible: false, missingSlots, boundSlots: bound, widgets: [] };
  }

  const domain = profile?.domain ?? detected.domain;
  const smartGran = chooseDateGranularity(domain, profile?.timeSpanHours);
  const built: GeneratedWidgetSpec[] = [];

  for (const w of preset.widgets) {
    const cfg: Record<string, unknown> = { ...w.slotConfig };
    let type = w.type;

    if (type !== "TEXT") {
      cfg.dataSource = dataSource;
    }

    // Substitute slot placeholders in title
    let title = w.title;
    for (const [k, v] of Object.entries(bound)) {
      title = title.replace(new RegExp(`\\$${k}\\b`, "g"), humanize(v));
    }
    if (/\$[a-z0-9_]+/i.test(title)) {
      // A referenced optional slot wasn't available; fall back gracefully
      if (type === "COMBO" && bound.metric1 && !bound.metric2) {
        type = "LINE";
        title = `Tren ${humanize(bound.metric1)}`;
      } else if (w.slotConfig.xField && String(w.slotConfig.xField).startsWith("$") && !resolveSlotToken(w.slotConfig.xField, bound)) {
        continue;
      } else if (w.slotConfig.kpiField && String(w.slotConfig.kpiField).startsWith("$") && !resolveSlotToken(w.slotConfig.kpiField, bound)) {
        continue;
      } else {
        title = title.replace(/\s*&\s*\$[a-z0-9_]+/gi, "").replace(/\$[a-z0-9_]+/gi, "").trim();
      }
    }

    // Resolve concrete field references
    if (typeof cfg.xField === "string" && cfg.xField.startsWith("$")) {
      const resolved = resolveSlotToken(cfg.xField, bound);
      if (!resolved) continue;
      cfg.xField = resolved;
    }
    if (typeof cfg.yField === "string" && cfg.yField.startsWith("$")) {
      const resolved = resolveSlotToken(cfg.yField, bound);
      if (!resolved) continue;
      cfg.yField = resolved;
    }
    if (Array.isArray(cfg.yFields)) {
      const ys = cfg.yFields
        .map((t) => resolveSlotToken(t, bound))
        .filter((v): v is string => Boolean(v));
      cfg.yFields = ys;
      if (type === "COMBO" && ys.length < 2) {
        type = "LINE";
      }
    }
    if (typeof cfg.kpiField === "string" && cfg.kpiField.startsWith("$")) {
      const resolved = resolveSlotToken(cfg.kpiField, bound);
      if (!resolved) continue;
      cfg.kpiField = resolved;
      if (type === "GAUGE" && cfg.targetValue === undefined) {
        const stats = profile?.columnStats?.[resolved];
        const rangeRule = getSensorRangeRule(resolved);
        cfg.targetValue =
          stats?.max && stats.max > 0
            ? Math.ceil(stats.max * 1.1)
            : rangeRule
            ? Math.min(rangeRule.max, 100)
            : 100;
      }
      if (!cfg.aggregation) {
        cfg.aggregation = chooseDefaultAggregation(resolved, domain);
      }
    }

    if (cfg.dateGranularity && domain === "IOT_TELEMETRY" && preset.category === "IOT") {
      cfg.dateGranularity = smartGran;
    }

    built.push({
      type,
      title: title || w.type,
      gridX: w.gridX,
      gridY: w.gridY,
      gridW: w.gridW,
      gridH: w.gridH,
      config: cfg,
    });
  }

  return {
    compatible: built.length > 0,
    missingSlots: [],
    boundSlots: bound,
    widgets: flowLayout(built),
  };
}

/**
 * Strip dataSource and any tenant-specific identifiers from builder widgets
 * so saved DashboardTemplate records can be safely shared within a tenant.
 */
export function sanitizeTemplateWidgets(
  widgets: Array<{
    type: string;
    title: string;
    gridX: number;
    gridY: number;
    gridW: number;
    gridH: number;
    config?: Record<string, unknown>;
  }>
): PresetWidgetTemplate[] {
  return widgets.slice(0, 12).map((w) => {
    const cleanCfg: Record<string, unknown> = { ...(w.config || {}) };
    delete cleanCfg.dataSource;
    delete cleanCfg.globalFilters;
    delete cleanCfg.dateRange;
    return {
      type: w.type as GeneratedWidgetSpec["type"],
      title: String(w.title || w.type).slice(0, 80),
      gridX: Number(w.gridX) || 0,
      gridY: Number(w.gridY) || 0,
      gridW: Number(w.gridW) || 4,
      gridH: Number(w.gridH) || 3,
      slotConfig: cleanCfg,
    };
  });
}

/**
 * Instantiate a user-saved template onto a selected dataSource.
 */
export function instantiateSavedTemplate(
  widgets: PresetWidgetTemplate[],
  dataSource: string
): GeneratedWidgetSpec[] {
  const mapped: GeneratedWidgetSpec[] = widgets.map((w) => ({
    type: w.type,
    title: w.title,
    gridX: w.gridX,
    gridY: w.gridY,
    gridW: w.gridW,
    gridH: w.gridH,
    config:
      w.type === "TEXT"
        ? { ...w.slotConfig }
        : { ...w.slotConfig, dataSource },
  }));
  return flowLayout(mapped);
}
