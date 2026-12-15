import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";
import {
  detectTableDomain,
  getSensorRangeRule,
  IOT_SENSOR_METRIC_RE,
  type TableDomain,
} from "@/lib/data-quality";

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
 * Generates contextual, explained widget recommendations tailored to IoT Telemetry,
 * Business Transactions, or General tabular datasets.
 */
export function recommendWidgetsForSource(
  dataSource: string,
  tableDisplayName: string,
  columns: SchemaCol[],
  profile?: VisualDataProfile
): {
  domain: TableDomain;
  summary: string;
  recommendations: WidgetRecommendation[];
} {
  const detected = detectTableDomain(columns);
  const domain: TableDomain = profile?.domain ?? detected.domain;
  const isIoT = domain === "IOT_TELEMETRY";

  const numericCols = columns.filter(
    (c) =>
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

  const summary = isIoT
    ? `Terdeteksi dataset IoT Telemetry (${detected.deviceCol || "device"}, ${dateCol || "waktu"}, ${detected.sensorCols.length} sensor). Direkomendasikan agregasi AVG/MAX dan granularitas per ${granularity}.`
    : `Dataset ${domain.toLowerCase()} dengan ${columns.length} kolom (${numericCols.length} metrik numerik).`;

  return { domain, summary, recommendations: recs };
}

/**
 * Pure offline heuristic dashboard layout generator based on column types & domain.
 * Produces a balanced 12-column executive dashboard (IoT-aware or Business-aware).
 */
export function buildHeuristicDashboard(
  dataSource: string,
  tableDisplayName: string,
  columns: SchemaCol[],
  prompt: string,
  profile?: VisualDataProfile
): { name: string; widgets: GeneratedWidgetSpec[] } {
  const { domain, recommendations } = recommendWidgetsForSource(
    dataSource,
    tableDisplayName,
    columns,
    profile
  );
  const isIoT = domain === "IOT_TELEMETRY";
  const widgets: GeneratedWidgetSpec[] = [];

  // Row 0: KPI Total Baris + Primary KPI + Secondary/Peak KPI + Summary Text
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
    },
  });

  const kpiRecs = recommendations.filter((r) => r.category === "kpi").slice(0, 2);
  kpiRecs.forEach((r, idx) => {
    widgets.push({
      ...r.widget,
      gridX: 3 + idx * 3,
      gridY: 0,
      gridW: 3,
      gridH: 2,
    });
  });

  const nextX = 3 + kpiRecs.length * 3;
  widgets.push({
    type: "TEXT",
    title: isIoT ? "Ringkasan Monitoring IoT" : "Ringkasan Analitik",
    gridX: nextX < 12 ? nextX : 9,
    gridY: 0,
    gridW: nextX < 12 ? 12 - nextX : 3,
    gridH: 2,
    config: {
      content: `## ${tableDisplayName}\n- **Domain:** ${isIoT ? "IoT Telemetry (AVG/MAX)" : "Analitik Bisnis"}\n- **Fokus:** ${prompt || "Monitoring KPI & tren utama"}`,
      color: GAUNG_CHART_COLORS[0],
    },
  });

  // Row 2: Main Trend (7 cols) + Gauge or Donut (5 cols)
  const trendRec = recommendations.find((r) => r.category === "trend");
  const rightRec =
    recommendations.find((r) => r.category === "threshold") ||
    recommendations.find((r) => r.category === "distribution");

  if (trendRec) {
    widgets.push({ ...trendRec.widget, gridX: 0, gridY: 2, gridW: 7, gridH: 4 });
  } else {
    const compRec = recommendations.find((r) => r.category === "comparison");
    if (compRec) {
      widgets.push({ ...compRec.widget, gridX: 0, gridY: 2, gridW: 7, gridH: 4 });
    }
  }

  if (rightRec) {
    widgets.push({ ...rightRec.widget, gridX: 7, gridY: 2, gridW: 5, gridH: 4 });
  }

  // Row 6: Comparison Bar (if trend existed) + Detail Table
  const compRec = recommendations.find((r) => r.category === "comparison");
  const tableRec = recommendations.find((r) => r.category === "detail");
  if (trendRec && compRec && tableRec) {
    widgets.push({ ...compRec.widget, gridX: 0, gridY: 6, gridW: 5, gridH: 4 });
    widgets.push({ ...tableRec.widget, gridX: 5, gridY: 6, gridW: 7, gridH: 4 });
  } else if (tableRec) {
    widgets.push({ ...tableRec.widget, gridX: 0, gridY: 6, gridW: 12, gridH: 4 });
  }

  return {
    name: `${isIoT ? "IoT Monitoring" : "Dashboard"} ${tableDisplayName}`,
    widgets,
  };
}
