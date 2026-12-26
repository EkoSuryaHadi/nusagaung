import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import {
  detectTableDomain,
  getSensorRangeRule,
  IOT_SENSOR_METRIC_RE,
  type TableDomain,
} from "@/lib/data-quality";
import {
  describeIntent,
  parsePromptIntent,
  type PromptIntent,
  type RequestIntent,
} from "@/lib/ai-prompt-parser";
import {
  isDateColumn,
  isNumericColumn,
  rankCategoryColumns,
  splitColumnTokens,
  type ColumnProfileHint,
  type SchemaCol,
} from "@/lib/ai-column-match";
import { packDashboardRows } from "@/lib/dashboard-layout";
import type { WidgetType } from "@/lib/widget-types";

export type { SchemaCol };

export interface GeneratedWidgetSpec {
  type: WidgetType;
  title: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  config: Record<string, unknown>;
}

export interface ColumnProfileStats extends ColumnProfileHint {
  min?: number;
  max?: number;
  avg?: number;
  sampleValues?: string[];
}

export interface VisualDataProfile {
  domain?: TableDomain;
  totalRows?: number;
  timeSpanHours?: number;
  columnStats?: Record<string, ColumnProfileStats>;
  sampleValues?: Record<string, string[]>;
}

export interface WidgetRecommendation {
  id: string;
  category: "trend" | "threshold" | "comparison" | "distribution" | "kpi" | "detail";
  reason: string;
  confidence: number;
  recommendedAgg: string;
  widget: GeneratedWidgetSpec;
}

const CUMULATIVE_COUNTER_RE =
  /(kwh|energy|flow|volume|liter|sales|revenue|omzet|amount|profit|laba|cost|biaya|qty|quantity|count|total|subtotal|pcs|unit_sold|clicks|impressions)/i;

/**
 * Intensive / duration / rate / score metrics that should be averaged (AVG), NOT summed!
 * e.g. AgingDays, DaysInInventory, price/unit_price, discount_pct, score, rating, age, latency.
 */
const INTENSIVE_AVERAGE_METRIC_RE =
  /\b(aging|agingdays|days|hari|duration|durasi|lead[ _]?time|cycle[ _]?time|latency|delay|rate|ratio|rasio|pct|percent|persen|margin[ _]?pct|score|skor|rating|age|usia|umur|unit[ _]?price|harga[ _]?satuan)\b/i;

const CURRENCY_RE =
  /\b(amount|sales|revenue|omzet|price|harga|nilai|profit|laba|cost|biaya|saldo|balance|difference|rp|idr|gmv|subtotal)\b/i;

const QUANTITY_RE = /\b(qty|quantity|kuantitas|jumlah|jml|units?|pcs)\b/i;

function isItemPrice(colName: string): boolean {
  const normalized = splitColumnTokens(colName).join(" ");
  return /\b(harga|price)\b/i.test(normalized) && !/\b(total|subtotal|jumlah)\b/i.test(normalized);
}

export function isContinuousSensorMetric(colName: string): boolean {
  if (CUMULATIVE_COUNTER_RE.test(colName)) return false;
  return IOT_SENSOR_METRIC_RE.test(colName);
}

export function isAveragePreferredMetric(colName: string): boolean {
  if (isContinuousSensorMetric(colName)) return true;
  const normalized = splitColumnTokens(colName).join(" ");
  return INTENSIVE_AVERAGE_METRIC_RE.test(normalized) || /aging|daysin/i.test(colName);
}

export function chooseDefaultAggregation(colName: string, domain: TableDomain): "AVG" | "SUM" {
  if (isAveragePreferredMetric(colName)) return "AVG";
  if (CUMULATIVE_COUNTER_RE.test(colName)) return "SUM";
  return domain === "IOT_TELEMETRY" ? "AVG" : "SUM";
}

export function chooseDateGranularity(
  domain: TableDomain,
  timeSpanHours?: number
): "minute" | "hour" | "day" | "month" {
  if (typeof timeSpanHours === "number" && Number.isFinite(timeSpanHours) && timeSpanHours > 0) {
    if (timeSpanHours <= 6) return "minute";
    if (timeSpanHours <= 168) return "hour"; // <= 7 days
    if (timeSpanHours <= 24 * 120) return "day"; // <= 4 months
    return "month";
  }
  return domain === "IOT_TELEMETRY" ? "hour" : "day";
}

function humanize(col: string): string {
  return col
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isCurrencyMetric(colName: string): boolean {
  if (!colName || isAveragePreferredMetric(colName)) return false;
  const normalized = splitColumnTokens(colName).join(" ");
  return CURRENCY_RE.test(normalized);
}

/**
 * Build a concrete GeneratedWidgetSpec from a parsed RequestIntent.
 */
function buildWidgetFromIntentRequest(
  req: RequestIntent,
  idx: number,
  dataSource: string,
  domain: TableDomain,
  defaults: {
    primaryNum: string;
    dateCol: string;
    deviceOrCatCol: string;
    defaultGranularity: "minute" | "hour" | "day" | "month";
    profile?: VisualDataProfile;
    globalFilters: Array<{ field: string; value: string; operator: string }>;
    dateRange?: { field: string; preset: string; from?: string; to?: string };
  }
): GeneratedWidgetSpec | null {
  const isIoT = domain === "IOT_TELEMETRY";
  const metric = req.metrics[0] || (req.countRows ? "" : defaults.primaryNum);
  const metrics = req.metrics.length > 0 ? req.metrics : metric ? [metric] : [];
  const rawAgg = req.countRows
    ? "COUNT"
    : req.aggregation || (metric ? chooseDefaultAggregation(metric, domain) : "COUNT");
  const agg =
    rawAgg === "SUM" && metric && isAveragePreferredMetric(metric) ? "AVG" : rawAgg;
  const isCurrency = metric ? isCurrencyMetric(metric) : false;
  const numFmt =
    req.numberFormat || (isCurrency ? "currency_idr" : isIoT || agg === "AVG" ? "standard" : "compact");
  const granularity = req.granularity || defaults.defaultGranularity;
  const color = GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length];

  const baseFilter: Record<string, unknown> = {};
  if (defaults.globalFilters.length > 0) baseFilter.globalFilters = defaults.globalFilters;
  if (defaults.dateRange) baseFilter.dateRange = defaults.dateRange;

  if (req.chart === "TABLE") {
    return {
      type: "TABLE",
      title: req.topN ? `Top ${req.topN} Data` : "Detail Data",
      gridX: 0,
      gridY: 0,
      gridW: 12,
      gridH: 4,
      config: { dataSource, limit: req.topN || 50, ...baseFilter },
    };
  }

  if (req.chart === "GAUGE") {
    const field = metric || "COUNT(*)";
    const stats = metric ? defaults.profile?.columnStats?.[metric] : undefined;
    const rangeRule = metric ? getSensorRangeRule(metric) : null;
    const smartTarget =
      req.targetValue ??
      (stats?.max && stats.max > 0
        ? Math.ceil(stats.max * 1.1)
        : rangeRule
        ? Math.min(rangeRule.max, 100)
        : 100);
    return {
      type: "GAUGE",
      title: metric ? `Monitor ${humanize(metric)}` : "Gauge Total",
      gridX: 0,
      gridY: 0,
      gridW: 5,
      gridH: 4,
      config: {
        dataSource,
        kpiField: field,
        aggregation: agg,
        targetValue: smartTarget,
        color,
        numberFormat: numFmt,
        ...baseFilter,
      },
    };
  }

  if (req.chart === "KPI") {
    const field = agg === "COUNT" || !metric ? "COUNT(*)" : metric;
    const aggLabel =
      agg === "AVG" ? "Rata-rata" : agg === "MAX" ? "Puncak" : agg === "MIN" ? "Terendah" : "Total";
    return {
      type: "KPI",
      title: field === "COUNT(*)" ? "Total Baris / Data" : `${aggLabel} ${humanize(field)}`,
      gridX: 0,
      gridY: 0,
      gridW: 4,
      gridH: 2,
      config: {
        dataSource,
        kpiField: field,
        aggregation: agg,
        color,
        numberFormat: field === "COUNT(*)" ? "compact" : numFmt,
        ...(req.targetValue !== undefined ? { targetValue: req.targetValue } : {}),
        ...baseFilter,
      },
    };
  }

  const xField =
    req.groupBy ||
    (req.wantTrend || req.granularity || req.chart === "LINE" || req.chart === "AREA" || req.chart === "COMBO"
      ? defaults.dateCol || defaults.deviceOrCatCol
      : defaults.deviceOrCatCol || defaults.dateCol);

  if (!xField) return null;

  const isDateX = xField === defaults.dateCol && !!defaults.dateCol;
  const chartType: GeneratedWidgetSpec["type"] =
    req.chart === "COMBO" && metrics.length < 2
      ? isDateX
        ? "LINE"
        : "BAR"
      : req.chart || (isDateX ? "LINE" : "BAR");

  const yField = agg === "COUNT" || metrics.length === 0 ? "COUNT(*)" : metrics[0];
  const yFields =
    agg === "COUNT" || metrics.length === 0
      ? []
      : chartType === "PIE"
      ? [metrics[0]]
      : metrics.slice(0, 3);

  const label = yField === "COUNT(*)" ? "Jumlah" : humanize(yField);
  const titleParts = [
    req.topN ? `${req.sortDir === "ASC" ? "Bottom" : "Top"} ${req.topN}` : "",
    chartType === "PIE" ? "Proporsi" : "",
    agg === "AVG" && yField !== "COUNT(*)" ? `Rata-rata ${label}` : label,
    `per ${humanize(xField)}`,
    isDateX && req.granularity ? `(${req.granularity})` : "",
  ].filter(Boolean);

  return {
    type: chartType,
    title: titleParts.join(" ").slice(0, 80),
    gridX: 0,
    gridY: 0,
    gridW: chartType === "PIE" ? 5 : 7,
    gridH: 4,
    config: {
      dataSource,
      xField,
      yField,
      yFields,
      aggregation: agg,
      ...(isDateX ? { dateGranularity: granularity } : {}),
      ...(req.sortDir
        ? { sortField: "value", sortDir: req.sortDir }
        : isDateX
        ? { sortField: "name", sortDir: "ASC" }
        : {}),
      ...(req.topN ? { limit: req.topN } : {}),
      ...(chartType === "BAR" && req.horizontal ? { orientation: "horizontal" } : {}),
      ...(req.stacked && (chartType === "BAR" || chartType === "AREA") ? { stacked: true } : {}),
      color,
      numberFormat: yField === "COUNT(*)" ? "compact" : numFmt,
      ...baseFilter,
    },
  };
}

/**
 * Generates contextual, explained widget recommendations tailored to IoT Telemetry,
 * Business Transactions, or Operational/Inventory datasets (and honors prompt intent when given).
 */
export function recommendWidgetsForSource(
  dataSource: string,
  tableDisplayName: string,
  columns: SchemaCol[],
  profile?: VisualDataProfile,
  promptOrIntent?: string | PromptIntent
): {
  domain: TableDomain;
  summary: string;
  intent?: PromptIntent;
  recommendations: WidgetRecommendation[];
} {
  const detected = detectTableDomain(columns);
  const domain: TableDomain = profile?.domain ?? detected.domain;
  const isIoT = domain === "IOT_TELEMETRY";
  const statsMap = profile?.columnStats;

  // Semantically classified columns (never treats "Sales Date", "SalesYear", or "RecordNo" as metrics!)
  const numericCols = columns.filter((c) => isNumericColumn(c, statsMap?.[c.name]));
  const dateCols = columns.filter((c) => isDateColumn(c, statsMap?.[c.name]));
  const rankedCatCols = rankCategoryColumns(columns, statsMap);

  const validSensors = detected.sensorCols.filter((s) =>
    numericCols.some((n) => n.name === s)
  );
  const primaryNum = validSensors[0] || numericCols[0]?.name || "";
  const secondaryNum =
    validSensors[1] || numericCols.find((c) => c.name !== primaryNum)?.name || "";

  // Prefer the primary event/sales/transaction date if multiple date columns exist
  const preferredDate =
    (detected.timestampCol && dateCols.some((d) => d.name === detected.timestampCol)
      ? detected.timestampCol
      : undefined) ||
    dateCols.find((d) => /sales|order|transaction|recorded|event/i.test(d.name))?.name ||
    dateCols[0]?.name ||
    "";
  const dateCol = preferredDate;

  const primaryCatCol =
    (isIoT && detected.deviceCol ? detected.deviceCol : undefined) ||
    rankedCatCols[0]?.name ||
    "";
  const statusCol = rankedCatCols.find((c) =>
    /\b(status|state|alert|severity|kondisi|recon[ _]?issue|category|kategori|unit[ _]?type|type[ _]?sold)\b/i.test(
      c.name.replace(/_/g, " ")
    )
  )?.name;
  const secondaryCatCol =
    (statusCol && statusCol !== primaryCatCol ? statusCol : undefined) ||
    rankedCatCols.find((c) => c.name !== primaryCatCol)?.name ||
    primaryCatCol;

  // Next to a quantity column, a price is per item: adding prices up gives a meaningless total.
  const hasQuantity = numericCols.some((c) => QUANTITY_RE.test(splitColumnTokens(c.name).join(" ")));
  const aggregationFor = (col: string) =>
    hasQuantity && isItemPrice(col) ? "AVG" : chooseDefaultAggregation(col, domain);

  const primaryAgg = primaryNum ? aggregationFor(primaryNum) : "COUNT";
  const isCurrency = primaryNum ? isCurrencyMetric(primaryNum) : false;
  const numFmt = isCurrency ? "currency_idr" : isIoT || primaryAgg === "AVG" ? "standard" : "compact";
  const granularity = chooseDateGranularity(domain, profile?.timeSpanHours);

  const recs: WidgetRecommendation[] = [];

  // 1. Time-series Trend (COMBO / LINE / AREA — falls back cleanly to COUNT(*) volume trend when no additive metric)
  // One combo chart uses one aggregation, so both metrics must suit it.
  if (dateCol && primaryNum && secondaryNum && (isIoT || aggregationFor(secondaryNum) === primaryAgg)) {
    recs.push({
      id: "rec-trend-combo",
      category: "trend",
      confidence: 0.96,
      recommendedAgg: primaryAgg,
      reason: isIoT
        ? `Terdeteksi data IoT dengan kolom waktu (${dateCol}) dan 2 sensor (${primaryNum} & ${secondaryNum}) → Combo Chart dengan agregasi ${primaryAgg} per ${granularity} paling jelas menampilkan korelasi sensor.`
        : `Kolom waktu (${dateCol}) dengan 2 metrik (${primaryNum} & ${secondaryNum}) → Combo Chart ideal membandingkan dua metrik sepanjang waktu.`,
      widget: {
        type: "COMBO",
        title: `Tren ${humanize(primaryNum)} & ${humanize(secondaryNum)}`,
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        config: {
          dataSource,
          xField: dateCol,
          yField: primaryNum,
          yFields: [primaryNum, secondaryNum],
          aggregation: primaryAgg,
          dateGranularity: granularity,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: numFmt,
        },
      },
    });
  } else if (dateCol && primaryNum && !isAveragePreferredMetric(primaryNum)) {
    recs.push({
      id: "rec-trend-line",
      category: "trend",
      confidence: 0.95,
      recommendedAgg: primaryAgg,
      reason: `Kolom waktu (${dateCol}) dan metrik (${primaryNum}) ideal divisualisasikan sebagai tren per ${granularity}.`,
      widget: {
        type: "AREA",
        title: `Tren ${humanize(primaryNum)}`,
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        config: {
          dataSource,
          xField: dateCol,
          yField: primaryNum,
          yFields: [primaryNum],
          aggregation: primaryAgg,
          dateGranularity: granularity,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: numFmt,
        },
      },
    });
  } else if (dateCol && isIoT && primaryNum) {
    recs.push({
      id: "rec-trend-iot-line",
      category: "trend",
      confidence: 0.95,
      recommendedAgg: primaryAgg,
      reason: `Sensor kontinu ${primaryNum} sebaiknya dipantau sebagai rata-rata (${primaryAgg}) per ${granularity}.`,
      widget: {
        type: "LINE",
        title: `Tren Rata-rata ${humanize(primaryNum)}`,
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        config: {
          dataSource,
          xField: dateCol,
          yField: primaryNum,
          yFields: [primaryNum],
          aggregation: primaryAgg,
          dateGranularity: granularity,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: "standard",
        },
      },
    });
  } else if (dateCol) {
    // Inventory / operational tables (like Databike): plot volume of records over time!
    recs.push({
      id: "rec-trend-volume",
      category: "trend",
      confidence: 0.93,
      recommendedAgg: "COUNT",
      reason: `Menampilkan tren jumlah transaksi/unit berdasarkan ${dateCol} per ${granularity}.`,
      widget: {
        type: "AREA",
        title: `Tren Volume per ${humanize(dateCol)}`,
        gridX: 0,
        gridY: 2,
        gridW: 7,
        gridH: 4,
        config: {
          dataSource,
          xField: dateCol,
          yField: "COUNT(*)",
          yFields: [],
          aggregation: "COUNT",
          dateGranularity: granularity,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: "compact",
        },
      },
    });
  }

  // 2. Threshold Gauge (for IoT sensors)
  if (primaryNum && isIoT) {
    const stats = statsMap?.[primaryNum];
    const rangeRule = getSensorRangeRule(primaryNum);
    const smartTarget =
      stats?.max && stats.max > 0
        ? Math.ceil(stats.max * 1.1)
        : rangeRule
        ? Math.min(rangeRule.max, 100)
        : 100;

    recs.push({
      id: "rec-gauge-sensor",
      category: "threshold",
      confidence: 0.93,
      recommendedAgg: primaryAgg,
      reason: `Metrik sensor ${primaryNum} cocok memakai Gauge untuk memantau posisi nilai ${primaryAgg} terhadap batas operasi (${smartTarget}).`,
      widget: {
        type: "GAUGE",
        title: `Monitor ${humanize(primaryNum)}`,
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        config: {
          dataSource,
          kpiField: primaryNum,
          aggregation: primaryAgg,
          targetValue: smartTarget,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: "standard",
        },
      },
    });
  }

  // 3. KPI Cards
  if (primaryNum) {
    recs.push({
      id: "rec-kpi-primary",
      category: "kpi",
      confidence: 0.94,
      recommendedAgg: primaryAgg,
      reason:
        primaryAgg === "AVG"
          ? `Metrik ${primaryNum} lebih bermakna diringkas sebagai rata-rata (AVG) daripada dijumlahkan.`
          : `KPI utama untuk memantau total ${primaryNum} secara sekilas.`,
      widget: {
        type: "KPI",
        title: `${primaryAgg === "AVG" ? "Rata-rata" : "Total"} ${humanize(primaryNum)}`,
        gridX: 3,
        gridY: 0,
        gridW: 3,
        gridH: 2,
        config: {
          dataSource,
          kpiField: primaryNum,
          aggregation: primaryAgg,
          color: GAUNG_CHART_COLORS[0],
          numberFormat: numFmt,
        },
      },
    });

    if (secondaryNum) {
      const secAgg = aggregationFor(secondaryNum);
      const secFmt = isCurrencyMetric(secondaryNum)
        ? "currency_idr"
        : secAgg === "AVG"
        ? "standard"
        : "compact";
      recs.push({
        id: "rec-kpi-secondary",
        category: "kpi",
        confidence: 0.9,
        recommendedAgg: secAgg,
        reason: `KPI pendamping untuk memantau ${secAgg === "AVG" ? "rata-rata" : "total"} ${secondaryNum}.`,
        widget: {
          type: "KPI",
          title: `${secAgg === "AVG" ? "Rata-rata" : "Total"} ${humanize(secondaryNum)}`,
          gridX: 6,
          gridY: 0,
          gridW: 3,
          gridH: 2,
          config: {
            dataSource,
            kpiField: secondaryNum,
            aggregation: secAgg,
            color: GAUNG_CHART_COLORS[1],
            numberFormat: secFmt,
          },
        },
      });
    } else if (isIoT) {
      recs.push({
        id: "rec-kpi-peak",
        category: "kpi",
        confidence: 0.9,
        recommendedAgg: "MAX",
        reason: `Nilai puncak (MAX) ${primaryNum} penting di IoT untuk mendeteksi spike atau overheat.`,
        widget: {
          type: "KPI",
          title: `Puncak (MAX) ${humanize(primaryNum)}`,
          gridX: 6,
          gridY: 0,
          gridW: 3,
          gridH: 2,
          config: {
            dataSource,
            kpiField: primaryNum,
            aggregation: "MAX",
            color: GAUNG_CHART_COLORS[2],
            numberFormat: "standard",
          },
        },
      });
    }
  }

  // 4. Category / Device Comparison (Horizontal Bar — uses ranked business dimension, NEVER RecordNo/ID!)
  if (primaryCatCol) {
    const distinct = statsMap?.[primaryCatCol]?.distinctCount;
    const useCountOnBar = !primaryNum || (!isIoT && isAveragePreferredMetric(primaryNum));
    const barAgg = useCountOnBar ? "COUNT" : primaryAgg;
    const barY = useCountOnBar ? "COUNT(*)" : primaryNum;

    recs.push({
      id: "rec-bar-compare",
      category: "comparison",
      confidence: 0.92,
      recommendedAgg: barAgg,
      reason: `Bar Chart horizontal membandingkan ${
        useCountOnBar ? "jumlah data/unit" : `${barAgg} ${primaryNum}`
      } per ${primaryCatCol}${distinct ? ` (${distinct} kategori unik)` : ""}.`,
      widget: {
        type: "BAR",
        title: `Top ${humanize(primaryCatCol)}`,
        gridX: 0,
        gridY: 6,
        gridW: 6,
        gridH: 4,
        config: {
          dataSource,
          xField: primaryCatCol,
          yField: barY,
          yFields: useCountOnBar ? [] : [primaryNum],
          aggregation: barAgg,
          sortField: "value",
          sortDir: "DESC",
          limit: 15,
          orientation: "horizontal",
          color: GAUNG_CHART_COLORS[1],
          numberFormat: useCountOnBar ? "compact" : numFmt,
        },
      },
    });
  }

  // 5. Status / Secondary Category Distribution (Donut / PIE)
  if (secondaryCatCol) {
    const useMetricInPie =
      !statusCol && !isIoT && Boolean(primaryNum) && !isAveragePreferredMetric(primaryNum);
    recs.push({
      id: "rec-pie-dist",
      category: "distribution",
      confidence: statusCol ? 0.93 : 0.87,
      recommendedAgg: useMetricInPie ? primaryAgg : "COUNT",
      reason: `Donut Chart menampilkan proporsi komposisi data berdasarkan ${secondaryCatCol}.`,
      widget: {
        type: "PIE",
        title: `Proporsi ${humanize(secondaryCatCol)}`,
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        config: {
          dataSource,
          xField: secondaryCatCol,
          yField: useMetricInPie ? primaryNum : "COUNT(*)",
          aggregation: useMetricInPie ? primaryAgg : "COUNT",
          donut: true,
          color: GAUNG_CHART_COLORS[2],
          numberFormat: useMetricInPie ? numFmt : "compact",
        },
      },
    });
  }

  // 6. Optional Second Bar Chart if primaryNum is an average/duration metric (e.g. Rata-rata AgingDays per Brand)
  if (primaryCatCol && primaryNum && !isIoT && isAveragePreferredMetric(primaryNum)) {
    recs.push({
      id: "rec-bar-avg-metric",
      category: "comparison",
      confidence: 0.89,
      recommendedAgg: "AVG",
      reason: `Membandingkan rata-rata ${primaryNum} antar ${primaryCatCol} untuk mendeteksi kategori dengan durasi/nilai tertinggi.`,
      widget: {
        type: "BAR",
        title: `Rata-rata ${humanize(primaryNum)} per ${humanize(primaryCatCol)}`,
        gridX: 6,
        gridY: 6,
        gridW: 6,
        gridH: 4,
        config: {
          dataSource,
          xField: primaryCatCol,
          yField: primaryNum,
          yFields: [primaryNum],
          aggregation: "AVG",
          sortField: "value",
          sortDir: "DESC",
          limit: 15,
          orientation: "horizontal",
          color: GAUNG_CHART_COLORS[3],
          numberFormat: "standard",
        },
      },
    });
  }

  // 7. Telemetry / Detail Table
  recs.push({
    id: "rec-table-detail",
    category: "detail",
    confidence: 0.88,
    recommendedAgg: "RAW",
    reason: isIoT
      ? `Tabel log telemetri terbaru untuk inspeksi cepat per perangkat dan audit detail.`
      : `Tabel detail baris untuk verifikasi data dan ekspor CSV.`,
    widget: {
      type: "TABLE",
      title: isIoT ? `Log Telemetri — ${tableDisplayName}` : `Detail Data ${tableDisplayName}`,
      gridX: 0,
      gridY: 10,
      gridW: 12,
      gridH: 4,
      config: {
        dataSource,
        limit: 50,
      },
    },
  });

  // Spread and composition views. Offered after the basics so they never push those out.
  const analytic: WidgetRecommendation[] = [];
  if (!isIoT) {
    const duration = numericCols.map((c) => c.name).find((n) => /aging|days|hari|umur|durasi|duration/i.test(n));
    const [catA, catB] = rankedCatCols.map((c) => c.name);
    const offer = (
      type: "HISTOGRAM" | "BOXPLOT" | "TREEMAP",
      title: string,
      reason: string,
      config: Record<string, unknown>
    ) =>
      analytic.push({
        id: `rec-${type.toLowerCase()}`,
        category: "distribution",
        confidence: 0.86,
        recommendedAgg: "COUNT",
        reason,
        widget: {
          type,
          title,
          gridX: 0,
          gridY: 10,
          gridW: 6,
          gridH: 4,
          config: { dataSource, color: GAUNG_CHART_COLORS[0], ...config },
        },
      });
    if (duration) {
      offer("HISTOGRAM", `Kelompok ${humanize(duration)}`, `Menunjukkan berapa data yang ${duration}-nya sudah tinggi, hal yang tidak terlihat dari rata-rata.`, {
        xField: duration,
      });
      if (catA) {
        offer("BOXPLOT", `Sebaran ${humanize(duration)} per ${humanize(catA)}`, `Membandingkan median dan sebaran ${duration} antar ${catA}.`, {
          xField: catA,
          yField: duration,
        });
      }
    }
    if (catA && catB) {
      offer("TREEMAP", `Komposisi ${humanize(catA)} & ${humanize(catB)}`, `Melihat porsi ${catB} di dalam tiap ${catA}.`, {
        xField: catA,
        columnField: catB,
        aggregation: "COUNT",
      });
    }
  }

  const intent: PromptIntent | undefined =
    typeof promptOrIntent === "string"
      ? promptOrIntent.trim()
        ? parsePromptIntent(promptOrIntent, {
            columns,
            sampleValues: profile?.sampleValues,
          })
        : undefined
      : promptOrIntent;

  const globalFilters = intent ? intent.filters : [];
  const dateRange =
    intent?.dateRange && dateCol
      ? {
          field: dateCol,
          preset: intent.dateRange.preset,
          ...(intent.dateRange.from ? { from: intent.dateRange.from } : {}),
          ...(intent.dateRange.to ? { to: intent.dateRange.to } : {}),
        }
      : undefined;

  const intentRecs: WidgetRecommendation[] = [];
  if (intent && intent.requests.length > 0) {
    intent.requests.slice(0, 4).forEach((req, idx) => {
      const built = buildWidgetFromIntentRequest(req, idx, dataSource, domain, {
        primaryNum,
        dateCol,
        deviceOrCatCol: primaryCatCol,
        defaultGranularity: granularity,
        profile,
        globalFilters,
        dateRange,
      });
      if (!built) return;
      intentRecs.push({
        id: `rec-intent-${idx}`,
        category:
          built.type === "KPI"
            ? "kpi"
            : built.type === "GAUGE"
            ? "threshold"
            : built.type === "PIE"
            ? "distribution"
            : built.type === "TABLE"
            ? "detail"
            : built.type === "LINE" || built.type === "AREA" || built.type === "COMBO"
            ? "trend"
            : "comparison",
        confidence: 0.98,
        recommendedAgg: String(built.config.aggregation || "RAW"),
        reason: `Sesuai prompt Anda: "${req.text}"`,
        widget: built,
      });
    });
  }

  const filteredDefaultRecs = intent?.exclude?.length
    ? recs.filter((r) => !intent.exclude.includes(r.widget.type as any))
    : recs;

  const mergedRecs = [...intentRecs, ...filteredDefaultRecs];
  let finalRecs = mergedRecs.slice(0, 8);
  const tableDetailRec = filteredDefaultRecs.find((r) => r.category === "detail");
  if (tableDetailRec && !finalRecs.some((r) => r.category === "detail")) {
    finalRecs = [...finalRecs.slice(0, 7), tableDetailRec];
  }
  const room = analytic.filter((r) => !intent?.exclude?.includes(r.widget.type as any));
  finalRecs = [...finalRecs, ...room].slice(0, 10);
  const understood = intent && !intent.isEmpty ? ` | Dipahami: ${describeIntent(intent)}` : "";

  const summary =
    (isIoT
      ? `Terdeteksi dataset IoT Telemetry (${detected.deviceCol || "device"}, ${dateCol || "waktu"}, ${validSensors.length} sensor). Direkomendasikan agregasi AVG/MAX dan granularitas per ${granularity}.`
      : `Terdeteksi ${rankedCatCols.length} dimensi kategori${
          primaryCatCol ? ` (utama: ${primaryCatCol})` : ""
        }, ${numericCols.length} metrik numerik${
          primaryNum ? ` (${primaryNum} → ${primaryAgg})` : ""
        }${dateCol ? `, dan kolom waktu ${dateCol}` : ""}.`) + understood;

  return { domain, summary, intent, recommendations: finalRecs };
}

/**
 * Pure offline heuristic dashboard layout generator based on column types, live profile,
 * domain, and parsed natural-language prompt intent.
 * Produces a balanced, full-width 12-column executive dashboard.
 */
export function buildHeuristicDashboard(
  dataSource: string,
  tableDisplayName: string,
  columns: SchemaCol[],
  prompt: string,
  profile?: VisualDataProfile,
  preparsedIntent?: PromptIntent
): { name: string; widgets: GeneratedWidgetSpec[]; intent?: PromptIntent } {
  const intent =
    preparsedIntent ??
    (prompt && prompt.trim()
      ? parsePromptIntent(prompt, {
          columns,
          sampleValues: profile?.sampleValues,
        })
      : undefined);

  const { domain, recommendations } = recommendWidgetsForSource(
    dataSource,
    tableDisplayName,
    columns,
    profile,
    intent
  );
  const isIoT = domain === "IOT_TELEMETRY";
  const dateCols = columns.filter((c) => isDateColumn(c, profile?.columnStats?.[c.name]));
  const dateCol = dateCols[0]?.name || "";
  const globalFilters = intent ? intent.filters : [];
  const dateRange =
    intent?.dateRange && dateCol
      ? {
          field: dateCol,
          preset: intent.dateRange.preset,
          ...(intent.dateRange.from ? { from: intent.dateRange.from } : {}),
          ...(intent.dateRange.to ? { to: intent.dateRange.to } : {}),
        }
      : undefined;

  const widgets: GeneratedWidgetSpec[] = [];
  const excluded = new Set(intent?.exclude || []);
  const filterPatch: Record<string, unknown> = {};
  if (globalFilters.length > 0) filterPatch.globalFilters = globalFilters;
  if (dateRange) filterPatch.dateRange = dateRange;

  const explicitRecs = recommendations.filter((r) => r.id.startsWith("rec-intent-"));
  const understoodText = intent && !intent.isEmpty ? describeIntent(intent) : "";

  if (!excluded.has("KPI")) {
    widgets.push({
      type: "KPI",
      title: isIoT ? "Total Pembacaan Telemetri" : "Total Data / Baris",
      gridX: 0,
      gridY: 0,
      gridW: 3,
      gridH: 2,
      config: {
        dataSource,
        kpiField: "COUNT(*)",
        aggregation: "COUNT",
        color: GAUNG_CHART_COLORS[0],
        numberFormat: "compact",
        ...filterPatch,
      },
    });
  }

  const kpiRecs = recommendations
    .filter((r) => r.category === "kpi" && !r.id.startsWith("rec-intent-"))
    .slice(0, 2);
  if (!excluded.has("KPI")) {
    kpiRecs.forEach((r) => {
      widgets.push({
        ...r.widget,
        gridW: 3,
        gridH: 2,
        config: { ...r.widget.config, ...filterPatch },
      });
    });
  }

  if (!excluded.has("TEXT" as any)) {
    const kpiCount = widgets.filter((w) => w.type === "KPI").length;
    widgets.push({
      type: "TEXT",
      title: isIoT ? "Ringkasan Monitoring IoT" : "Ringkasan Analitik",
      gridX: 0,
      gridY: 0,
      gridW: kpiCount < 4 ? (4 - kpiCount) * 3 : 12,
      gridH: 2,
      config: {
        content: [
          `## ${tableDisplayName}`,
          `- **Domain:** ${isIoT ? "IoT Telemetry (AVG/MAX)" : "Analitik Operasional & Bisnis"}`,
          `- **Fokus:** ${prompt || "Monitoring KPI, komposisi kategori & tren utama"}`,
          understoodText ? `- **Dipahami:** ${understoodText}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        color: GAUNG_CHART_COLORS[0],
      },
    });
  }

  for (const er of explicitRecs) {
    if (widgets.length >= 8) break;
    widgets.push({
      ...er.widget,
      gridW: er.widget.type === "KPI" ? 4 : er.widget.type === "TABLE" ? 12 : 6,
      gridH: er.widget.type === "KPI" ? 2 : 4,
    });
  }

  const usedIds = new Set<string>(explicitRecs.map((r) => r.id));
  const detailRec = recommendations.find((r) => r.category === "detail" && !usedIds.has(r.id));
  const reserveTableSlot = Boolean(detailRec && !excluded.has("TABLE"));
  const chartCap = reserveTableSlot ? 7 : 8;

  const defaults = [
    recommendations.find((r) => r.category === "trend" && !usedIds.has(r.id)),
    recommendations.find((r) => r.category === "threshold" && !usedIds.has(r.id)) ||
      recommendations.find((r) => r.category === "distribution" && !usedIds.has(r.id)),
    ...recommendations.filter((r) => r.category === "comparison" && !usedIds.has(r.id)).slice(0, 2),
  ];

  for (const rec of defaults) {
    if (!rec || widgets.length >= chartCap || usedIds.has(rec.id)) continue;
    if (excluded.has(rec.widget.type as any)) continue;
    usedIds.add(rec.id);
    const width =
      rec.widget.type === "COMBO" || rec.widget.type === "LINE" || rec.widget.type === "AREA"
        ? 7
        : rec.widget.type === "PIE" || rec.widget.type === "GAUGE"
        ? 5
        : 6;
    widgets.push({
      ...rec.widget,
      gridW: width,
      gridH: 4,
      config: { ...rec.widget.config, ...filterPatch },
    });
  }

  if (reserveTableSlot && detailRec && widgets.length < 8) {
    widgets.push({
      ...detailRec.widget,
      gridW: 12,
      gridH: 4,
      config: { ...detailRec.widget.config, ...filterPatch },
    });
  }

  return {
    name: `${isIoT ? "IoT Monitoring" : "Dashboard"} ${tableDisplayName}`,
    widgets: packDashboardRows(widgets.slice(0, 8)),
    intent,
  };
}
