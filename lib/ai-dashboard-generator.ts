import { GAUNG_CHART_COLORS } from "@/lib/antd-theme";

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

/**
 * Pure offline heuristic dashboard layout generator based on column types.
 * Produces a balanced 12-column executive dashboard (KPIs + Trend/Combo + Donut + Table).
 */
export function buildHeuristicDashboard(
  dataSource: string,
  tableDisplayName: string,
  columns: SchemaCol[],
  prompt: string
): { name: string; widgets: GeneratedWidgetSpec[] } {
  const numericCols = columns.filter(
    (c) =>
      /int|float|double|numeric|decimal|real|bigint|amount|total|sales|revenue|price|profit|qty|score|temp/i.test(
        `${c.type} ${c.name}`
      ) && !/id$/i.test(c.name)
  );
  const dateCols = columns.filter((c) =>
    /date|time|timestamp|tgl|waktu|bulan|tahun|created/i.test(`${c.type} ${c.name}`)
  );
  const catCols = columns.filter(
    (c) =>
      !numericCols.some((n) => n.name === c.name) &&
      !dateCols.some((d) => d.name === c.name) &&
      !/id$/i.test(c.name)
  );

  const primaryNum = numericCols[0]?.name || "";
  const secondaryNum = numericCols[1]?.name || "";
  const dateCol = dateCols[0]?.name || "";
  const catCol = catCols[0]?.name || columns[0]?.name || "";
  const isCurrency = /amount|sales|revenue|omzet|price|harga|nilai|profit|rp|idr/i.test(primaryNum);

  const widgets: GeneratedWidgetSpec[] = [];

  widgets.push({
    type: "KPI",
    title: "Total Transaksi / Baris",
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

  if (primaryNum) {
    widgets.push({
      type: "KPI",
      title: `Total ${primaryNum.replace(/_/g, " ")}`,
      gridX: 3,
      gridY: 0,
      gridW: 3,
      gridH: 2,
      config: {
        dataSource,
        kpiField: primaryNum,
        aggregation: "SUM",
        color: GAUNG_CHART_COLORS[0],
        numberFormat: isCurrency ? "currency_idr" : "compact",
      },
    });
    widgets.push({
      type: "KPI",
      title: `Rata-rata ${primaryNum.replace(/_/g, " ")}`,
      gridX: 6,
      gridY: 0,
      gridW: 3,
      gridH: 2,
      config: {
        dataSource,
        kpiField: primaryNum,
        aggregation: "AVG",
        color: GAUNG_CHART_COLORS[1],
        numberFormat: isCurrency ? "currency_idr" : "standard",
      },
    });
  }

  widgets.push({
    type: "TEXT",
    title: "Ringkasan Analitik",
    gridX: primaryNum ? 9 : 3,
    gridY: 0,
    gridW: primaryNum ? 3 : 9,
    gridH: 2,
    config: {
      content: `## ${tableDisplayName}\n- **Fokus:** ${prompt || "Monitoring KPI & tren utama"}\n- Klik bar/slice di Viewer untuk **Cross-Filter** otomatis.`,
      color: GAUNG_CHART_COLORS[0],
    },
  });

  if (dateCol && primaryNum && secondaryNum) {
    widgets.push({
      type: "COMBO",
      title: `Tren ${primaryNum} & ${secondaryNum}`,
      gridX: 0,
      gridY: 2,
      gridW: 7,
      gridH: 4,
      config: {
        dataSource,
        xField: dateCol,
        yField: primaryNum,
        yFields: [primaryNum, secondaryNum],
        aggregation: "SUM",
        dateGranularity: "day",
        color: GAUNG_CHART_COLORS[0],
        numberFormat: isCurrency ? "currency_idr" : "compact",
      },
    });
  } else if (dateCol && primaryNum) {
    widgets.push({
      type: "AREA",
      title: `Tren ${primaryNum.replace(/_/g, " ")}`,
      gridX: 0,
      gridY: 2,
      gridW: 7,
      gridH: 4,
      config: {
        dataSource,
        xField: dateCol,
        yField: primaryNum,
        yFields: [primaryNum],
        aggregation: "SUM",
        dateGranularity: "day",
        color: GAUNG_CHART_COLORS[0],
        numberFormat: isCurrency ? "currency_idr" : "compact",
      },
    });
  } else if (catCol) {
    widgets.push({
      type: "BAR",
      title: `Top ${catCol.replace(/_/g, " ")}`,
      gridX: 0,
      gridY: 2,
      gridW: 7,
      gridH: 4,
      config: {
        dataSource,
        xField: catCol,
        yField: primaryNum || "COUNT(*)",
        yFields: primaryNum ? [primaryNum] : [],
        aggregation: primaryNum ? "SUM" : "COUNT",
        sortField: "value",
        sortDir: "DESC",
        orientation: "horizontal",
        color: GAUNG_CHART_COLORS[0],
        numberFormat: isCurrency ? "currency_idr" : "compact",
      },
    });
  }

  if (catCol) {
    widgets.push({
      type: "PIE",
      title: `Proporsi per ${catCol.replace(/_/g, " ")}`,
      gridX: 7,
      gridY: 2,
      gridW: 5,
      gridH: 4,
      config: {
        dataSource,
        xField: catCol,
        yField: primaryNum || "COUNT(*)",
        aggregation: primaryNum ? "SUM" : "COUNT",
        donut: true,
        color: GAUNG_CHART_COLORS[1],
        numberFormat: isCurrency ? "currency_idr" : "compact",
      },
    });
  }

  widgets.push({
    type: "TABLE",
    title: `Detail Data ${tableDisplayName}`,
    gridX: 0,
    gridY: 6,
    gridW: 12,
    gridH: 4,
    config: {
      dataSource,
      xField: columns[0]?.name || "",
      sortField: dateCol || primaryNum || "",
      sortDir: "DESC",
      color: GAUNG_CHART_COLORS[0],
    },
  });

  const cleanName = prompt
    ? `Dashboard: ${prompt.slice(0, 48)}`
    : `Dashboard ${tableDisplayName}`;

  return { name: cleanName, widgets };
}
