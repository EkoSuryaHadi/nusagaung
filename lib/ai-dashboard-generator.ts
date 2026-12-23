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
import { flowLayout } from "@/lib/dashboard-layout";

export interface SchemaCol {
  name: string;
  type: string;
}

export interface GeneratedWidgetSpec {
  type: "KPI" | "LINE" | "BAR" | "PIE" | "AREA" | "TABLE" | "TEXT" | "COMBO" | "GAUGE";
  title: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  config: Record<string, unknown>;
}

export interface ColumnProfileStats {
  distinctCount?: number;
  min?: number;
  max?: number;
  avg?: number;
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
  /(kwh|energy|flow|volume|liter|sales|revenue|omzet|amount|price|harga|profit|qty|quantity|count|total|pcs|unit_sold|clicks|impressions)/i;

const CURRENCY_RE = /amount|sales|revenue|omzet|price|harga|nilai|profit|rp|idr/i;

export function isContinuousSensorMetric(colName: string): boolean {
  if (CUMULATIVE_COUNTER_RE.test(colName)) return false;
  return IOT_SENSOR_METRIC_RE.test(colName);
}

export function chooseDefaultAggregation(colName: string, domain: TableDomain): "AVG" | "SUM" {
  if (isContinuousSensorMetric(colName)) return "AVG";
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
    if (timeSpanHours <= 24 * 180) return "day";
    return "month";
  }
  return domain === "IOT_TELEMETRY" ? "hour" : "day";
}

function humanize(col: string): string {
  return col.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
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
    rawAgg === "SUM" && metric && isContinuousSensorMetric(metric) ? "AVG" : rawAgg;
  const isCurrency = metric ? CURRENCY_RE.test(metric) : false;
  const numFmt =
    req.numberFormat || (isCurrency ? "currency_idr" : isIoT ? "standard" : "compact");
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
      gridW: 4,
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
    agg === "AVG" ? `Rata-rata ${label}` : label,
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
      ...(req.sortDir ? { sortField: "value", sortDir: req.sortDir } : isDateX ? { sortField: "name", sortDir: "ASC" } : {}),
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
 * Business Transactions, or General tabular datasets (and honors prompt intent when given).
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

  const numericCols = columns.filter(
    (c) =>
      // Kolom bertipe tanggal/waktu bukan metrik ("timestamp" mengandung "amp").
      !/date|time/i.test(c.type) &&
      /int|float|double|numeric|decimal|real|bigint|amount|total|sales|revenue|price|profit|qty|score|temp|suhu|hum|press|volt|amp|watt|rpm|ph|co2|lux|batt|rssi|speed|level|kwh/i.test(
        `${c.type} ${c.name}`
      ) && !/^(id|.*_id)$/i.test(c.name)
  );

  const dateCols = columns.filter(
    (c) =>
      c.name === detected.timestampCol ||
      /date|time|timestamp|tgl|waktu|bulan|tahun|created|recorded|ts$/i.test(`${c.type} ${c.name}`)
  );

  const catCols = columns.filter(
    (c) =>
      !numericCols.some((n) => n.name === c.name) &&
      !dateCols.some((d) => d.name === c.name)
  );

  const primaryNum =
    detected.sensorCols[0] || numericCols[0]?.name || "";
  const secondaryNum =
    detected.sensorCols[1] ||
    numericCols.find((c) => c.name !== primaryNum)?.name ||
    "";
  const dateCol = detected.timestampCol || dateCols[0]?.name || "";
  const deviceOrCatCol =
    detected.deviceCol ||
    catCols.find((c) => !/^(id)$/i.test(c.name))?.name ||
    catCols[0]?.name ||
    columns[0]?.name ||
    "";
  const statusCol = catCols.find((c) => /status|state|alert|severity|level|mode|zone|location|lokasi|area/i.test(c.name))?.name;

  const primaryAgg = primaryNum ? chooseDefaultAggregation(primaryNum, domain) : "COUNT";
  const secondaryAgg = secondaryNum ? chooseDefaultAggregation(secondaryNum, domain) : "AVG";
  const isCurrency = primaryNum ? CURRENCY_RE.test(primaryNum) : false;
  const numFmt = isCurrency ? "currency_idr" : isIoT ? "standard" : "compact";
  const granularity = chooseDateGranularity(domain, profile?.timeSpanHours);

  const recs: WidgetRecommendation[] = [];

  // 1. Time-series Trend (LINE / COMBO / AREA)
  if (dateCol && primaryNum && secondaryNum) {
    recs.push({
      id: "rec-trend-combo",
      category: "trend",
      confidence: 0.96,
      recommendedAgg: primaryAgg,
      reason: isIoT
        ? `Terdeteksi data IoT dengan kolom waktu (${dateCol}) dan 2 sensor (${primaryNum} & ${secondaryNum}) → Combo Chart dengan agregasi ${primaryAgg} per ${granularity} paling jelas menampilkan korelasi sensor.`
        : `Terdeteksi kolom waktu (${dateCol}) dan 2 metrik numerik → Combo Chart menampilkan perbandingan tren ${primaryNum} & ${secondaryNum}.`,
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
  } else if (dateCol && primaryNum) {
    recs.push({
      id: "rec-trend-line",
      category: "trend",
      confidence: 0.95,
      recommendedAgg: primaryAgg,
      reason: isIoT
        ? `Sensor kontinu ${primaryNum} sebaiknya dilihat sebagai rata-rata (${primaryAgg}) per ${granularity} agar fluktuasi dan anomali terbaca akurat.`
        : `Kolom waktu ${dateCol} dan metrik ${primaryNum} ideal divisualisasikan sebagai tren ${granularity}.`,
      widget: {
        type: isIoT ? "LINE" : "AREA",
        title: `Tren ${primaryAgg === "AVG" ? "Rata-rata " : ""}${humanize(primaryNum)}`,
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
  }

  // 2. Threshold Gauge (especially valuable for IoT sensors!)
  if (primaryNum && isIoT) {
    const stats = profile?.columnStats?.[primaryNum];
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
      reason: isIoT
        ? `Ringkasan nilai ${primaryAgg} ${primaryNum} (bukan SUM, karena metrik sensor bersifat intensif/kontinu).`
        : `KPI utama untuk memantau ${primaryAgg} ${primaryNum} secara sekilas.`,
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

    if (isIoT) {
      recs.push({
        id: "rec-kpi-peak",
        category: "kpi",
        confidence: 0.9,
        recommendedAgg: "MAX",
        reason: `Nilai puncak (MAX) ${primaryNum} penting di IoT untuk langsung mendeteksi spike atau overheat.`,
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

  // 4. Device / Category Comparison (Horizontal Bar)
  if (deviceOrCatCol) {
    const distinct = profile?.columnStats?.[deviceOrCatCol]?.distinctCount;
    recs.push({
      id: "rec-bar-compare",
      category: "comparison",
      confidence: 0.91,
      recommendedAgg: primaryNum ? primaryAgg : "COUNT",
      reason: isIoT
        ? `Membandingkan ${primaryNum ? `${primaryAgg} ${primaryNum}` : "jumlah pembacaan"} antar ${deviceOrCatCol}${distinct ? ` (${distinct} unik)` : ""} untuk menemukan perangkat dengan nilai tertinggi.`
        : `Bar Chart horizontal ideal untuk melihat ranking Top ${deviceOrCatCol}.`,
      widget: {
        type: "BAR",
        title: `Perbandingan ${humanize(deviceOrCatCol)}`,
        gridX: 0,
        gridY: 6,
        gridW: 6,
        gridH: 4,
        config: {
          dataSource,
          xField: deviceOrCatCol,
          yField: primaryNum || "COUNT(*)",
          yFields: primaryNum ? [primaryNum] : [],
          aggregation: primaryNum ? primaryAgg : "COUNT",
          sortField: "value",
          sortDir: "DESC",
          orientation: "horizontal",
          color: GAUNG_CHART_COLORS[1],
          numberFormat: numFmt,
        },
      },
    });
  }

  // 5. Status / Category Distribution (PIE / Donut)
  const pieCol = statusCol || deviceOrCatCol;
  if (pieCol) {
    recs.push({
      id: "rec-pie-dist",
      category: "distribution",
      confidence: statusCol ? 0.92 : 0.85,
      recommendedAgg: statusCol ? "COUNT" : primaryNum && !isIoT ? primaryAgg : "COUNT",
      reason: statusCol
        ? `Kolom status/kategori (${statusCol}) paling mudah dibaca proporsinya dengan Donut Chart.`
        : `Menampilkan proporsi distribusi data per ${pieCol}.`,
      widget: {
        type: "PIE",
        title: `Proporsi per ${humanize(pieCol)}`,
        gridX: 7,
        gridY: 2,
        gridW: 5,
        gridH: 4,
        config: {
          dataSource,
          xField: pieCol,
          yField: statusCol || isIoT ? "COUNT(*)" : primaryNum || "COUNT(*)",
          aggregation: statusCol || isIoT ? "COUNT" : primaryNum ? primaryAgg : "COUNT",
          color: GAUNG_CHART_COLORS[0],
          numberFormat: statusCol || isIoT ? "compact" : numFmt,
        },
      },
    });
  }

  // 6. Telemetry / Detail Table
  recs.push({
    id: "rec-table-detail",
    category: "detail",
    confidence: 0.88,
    recommendedAgg: "RAW",
    reason: isIoT
      ? `Tabel log telemetri terbaru untuk inspeksi cepat per perangkat dan audit detail.`
      : `Tabel detail baris untuk verifikasi angka dan ekspor CSV.`,
    widget: {
      type: "TABLE",
      title: isIoT ? `Log Telemetri — ${tableDisplayName}` : `Detail Data ${tableDisplayName}`,
      gridX: 0,
      gridY: 6,
      gridW: 12,
      gridH: 4,
      config: {
        dataSource,
        limit: 50,
      },
    },
  });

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
        deviceOrCatCol,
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

  const finalRecs = [...intentRecs, ...filteredDefaultRecs].slice(0, 6);
  const understood = intent && !intent.isEmpty ? ` | Dipahami: ${describeIntent(intent)}` : "";

  const summary = (
    isIoT
      ? `Terdeteksi dataset IoT Telemetry (${detected.deviceCol || "device"}, ${dateCol || "waktu"}, ${detected.sensorCols.length} sensor). Direkomendasikan agregasi AVG/MAX dan granularitas per ${granularity}.`
      : `Dataset ${domain.toLowerCase()} dengan ${columns.length} kolom (${numericCols.length} metrik numerik).`
  ) + understood;

  return { domain, summary, intent, recommendations: finalRecs };
}

/**
 * Pure offline heuristic dashboard layout generator based on column types, domain,
 * and parsed natural-language prompt intent.
 * Produces a balanced, non-overlapping 12-column executive dashboard.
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
  const detected = detectTableDomain(columns);
  const dateCol = detected.timestampCol || "";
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

  // Row 0: If user gave explicit prompt requests, place them front and center!
  const explicitRecs = recommendations.filter((r) => r.id.startsWith("rec-intent-"));
  const understoodText = intent && !intent.isEmpty ? describeIntent(intent) : "";

  if (!excluded.has("KPI")) {
    widgets.push({
      type: "KPI",
      title: isIoT ? "Total Pembacaan Telemetri" : "Total Transaksi / Baris",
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
          `- **Domain:** ${isIoT ? "IoT Telemetry (AVG/MAX)" : "Analitik Bisnis"}`,
          `- **Fokus:** ${prompt || "Monitoring KPI & tren utama"}`,
          understoodText ? `- **Dipahami:** ${understoodText}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        color: GAUNG_CHART_COLORS[0],
      },
    });
  }

  // Place explicit prompt-driven widgets right below the KPI header
  for (const er of explicitRecs) {
    if (widgets.length >= 8) break;
    widgets.push({
      ...er.widget,
      gridW: er.widget.type === "KPI" ? 4 : er.widget.type === "TABLE" ? 12 : 6,
      gridH: er.widget.type === "KPI" ? 2 : 4,
    });
  }

  // Fill remaining slots with domain-aware default widgets (avoiding duplicates & exclusions)
  const existingTypes = new Set(widgets.map((w) => w.type));
  const defaults = [
    recommendations.find((r) => r.category === "trend" && !r.id.startsWith("rec-intent-")),
    recommendations.find((r) => r.category === "threshold" && !r.id.startsWith("rec-intent-")) ||
      recommendations.find((r) => r.category === "distribution" && !r.id.startsWith("rec-intent-")),
    recommendations.find((r) => r.category === "comparison" && !r.id.startsWith("rec-intent-")),
    recommendations.find((r) => r.category === "detail" && !r.id.startsWith("rec-intent-")),
  ];

  for (const rec of defaults) {
    if (!rec || widgets.length >= 8) continue;
    if (excluded.has(rec.widget.type as any)) continue;
    if (explicitRecs.length > 0 && existingTypes.has(rec.widget.type)) continue;
    const width =
      rec.widget.type === "TABLE"
        ? 12
        : rec.widget.type === "COMBO" || rec.widget.type === "LINE" || rec.widget.type === "AREA"
        ? 7
        : 5;
    widgets.push({
      ...rec.widget,
      gridW: width,
      gridH: 4,
      config: { ...rec.widget.config, ...filterPatch },
    });
    existingTypes.add(rec.widget.type);
  }

  return {
    name: `${isIoT ? "IoT Monitoring" : "Dashboard"} ${tableDisplayName}`,
    widgets: flowLayout(widgets.slice(0, 8)),
    intent,
  };
}
