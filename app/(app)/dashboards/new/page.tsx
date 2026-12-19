"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { 
  LineChart, BarChart3, PieChart, AreaChart, Gauge, Table2, Type,
  LayoutDashboard, TrendingUp, PenTool, Trash2, Copy, Save, Eye, 
  Grid3X3, AlignJustify, Palette, Maximize2, Undo2, Redo2, Sparkles, Layers, BookmarkPlus
} from "lucide-react";
import { Responsive, useContainerWidth } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { authFetch } from "@/lib/auth-client";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { GAUNG_CHART_COLORS } from "@/components/charts";
import { WidgetRenderer, type WidgetType } from "@/components/dashboard/WidgetRenderer";
import { useUndoRedo } from "@/components/dashboard/builder/useUndoRedo";
import { AiGenerateModal } from "@/components/dashboard/builder/AiGenerateModal";
import { AiRecommendPanel } from "@/components/dashboard/builder/AiRecommendPanel";
import { SaveTemplateModal } from "@/components/dashboard/builder/SaveTemplateModal";
import {
  BUILTIN_PRESETS,
  bindPresetToTable,
  instantiateSavedTemplate,
  type DashboardPresetSpec,
  type PresetWidgetTemplate,
  type TemplateCategory,
} from "@/lib/dashboard-presets";
import { isContinuousSensorMetric } from "@/lib/ai-dashboard-generator";

/* ──────────────────────────────────────────────
   Types & Constants
   ────────────────────────────────────────────── */

interface WidgetConfig {
  dataSource: string;
  xField: string;
  yField: string;
  yFields?: string[];     // Multi-series Y metric columns
  content?: string;     // Text widget markdown / plain content
  color: string;
  // KPI specific
  aggregation: string;   // SUM | AVG | COUNT | MIN | MAX
  kpiField: string;      // column to aggregate for KPI
  groupBy: string;       // optional group by
  // Filter
  filterField: string;
  filterValue: string;
  // Sort
  sortField: string;
  sortDir: string;       // ASC | DESC
  // Number Formatting (Paket 4)
  numberFormat?: string; // standard | compact | currency_idr | percent
  decimals?: number;
  prefix?: string;
  suffix?: string;
  // Enterprise BI & Advanced Variants (Paket 5 & 6)
  dateGranularity?: string;
  targetValue?: number;
  orientation?: "vertical" | "horizontal";
  stacked?: boolean;
  donut?: boolean;
}

interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  config: WidgetConfig;
}

interface TableOption {
  layer: string;
  tableName: string;
  displayName: string;
  rowsCount?: number;
}

interface ColumnInfo {
  name: string;
  type: string; // numeric | text | date | categorical
  pgType: string; // original PostgreSQL type
  sampleCount: number;
}

interface TemplateOption {
  id: string;
  icon: string;
  label: string;
  desc: string;
  layout: "overview" | "deep" | "table" | "custom";
}

const WIDGET_TYPE_LABELS: Record<WidgetType, string> = {
  LINE: "Line Chart",
  BAR: "Bar Chart",
  PIE: "Pie / Donut",
  AREA: "Area Chart",
  COMBO: "Combo (Bar+Line)",
  KPI: "KPI Card",
  GAUGE: "Gauge Target",
  TABLE: "Table",
  TEXT: "Text (Markdown)",
};

const PALETTE_ITEMS: { type: WidgetType; icon: string; label: string }[] = [
  { type: "LINE", icon: "LineChart", label: "Line Chart" },
  { type: "BAR", icon: "BarChart3", label: "Bar Chart" },
  { type: "PIE", icon: "PieChart", label: "Pie / Donut" },
  { type: "AREA", icon: "AreaChart", label: "Area Chart" },
  { type: "COMBO", icon: "Layers", label: "Combo Chart" },
  { type: "KPI", icon: "Gauge", label: "KPI Card" },
  { type: "GAUGE", icon: "Gauge", label: "Gauge Target" },
  { type: "TABLE", icon: "Table2", label: "Table" },
  { type: "TEXT", icon: "Type", label: "Markdown Text" },
];

const DEFAULT_CONFIG: WidgetConfig = {
  dataSource: "",
  xField: "",
  yField: "",
  yFields: [],
  content: "",
  color: GAUNG_CHART_COLORS[0],
  aggregation: "SUM",
  kpiField: "",
  groupBy: "",
  filterField: "",
  filterValue: "",
  sortField: "",
  sortDir: "ASC",
  numberFormat: "standard",
  prefix: "",
  suffix: "",
};

/* ──────────────────────────────────────────────
   Helpers
   ────────────────────────────────────────────── */

function generateWidgetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `widget-${crypto.randomUUID()}`;
  }
  return `widget-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

function newWidget(type: WidgetType, count: number): Widget {
  const sizes: Record<WidgetType, { w: number; h: number }> = {
    KPI: { w: 3, h: 2 },
    GAUGE: { w: 3, h: 3 },
    BAR: { w: 4, h: 3 },
    LINE: { w: 6, h: 4 },
    COMBO: { w: 6, h: 4 },
    PIE: { w: 4, h: 3 },
    AREA: { w: 6, h: 4 },
    TABLE: { w: 6, h: 4 },
    TEXT: { w: 4, h: 2 },
  };
  const sz = sizes[type] || { w: 4, h: 3 };
  return {
    id: generateWidgetId(),
    type,
    title: `${WIDGET_TYPE_LABELS[type]} ${count}`,
    gridX: (count * 4) % 12,
    gridY: Infinity, // push to bottom
    gridW: sz.w,
    gridH: sz.h,
    config: { ...DEFAULT_CONFIG },
  };
}

/* ──────────────────────────────────────────────
   Live Preview Helpers
   ────────────────────────────────────────────── */

interface WidgetPreviewState {
  rows?: Record<string, unknown>[];
  loading?: boolean;
  error?: string | null;
}

function buildPreviewSignature(w: Widget): string | null {
  if (w.type === "TEXT") return null;
  if (!w.config.dataSource || !w.config.dataSource.trim()) return null;
  if (
    (w.type === "BAR" || w.type === "LINE" || w.type === "AREA" || w.type === "PIE" || w.type === "COMBO") &&
    !w.config.xField &&
    !w.config.groupBy
  ) {
    return null;
  }
  return JSON.stringify({
    type: w.type,
    dataSource: w.config.dataSource,
    xField: w.config.xField || "",
    yField: w.config.yField || "",
    yFields: Array.isArray(w.config.yFields) ? w.config.yFields : [],
    kpiField: w.config.kpiField || "",
    aggregation: w.config.aggregation || "",
    groupBy: w.config.groupBy || "",
    filterField: w.config.filterField || "",
    filterValue: w.config.filterValue || "",
    dateGranularity: w.config.dateGranularity || "",
    sortField: w.config.sortField || "",
    sortDir: w.config.sortDir || "",
  });
}

/* ──────────────────────────────────────────────
   Main Page Component
   ────────────────────────────────────────────── */

export default function NewDashboardPage() {
  const [name, setName] = useState("");
  const {
    state: widgets,
    setState: setWidgets,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useUndoRedo<Widget[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiRecommendOpen, setAiRecommendOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [aiNotice, setAiNotice] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const [presets, setPresets] = useState<DashboardPresetSpec[]>(BUILTIN_PRESETS);
  const [savedTemplates, setSavedTemplates] = useState<
    Array<{
      id: string;
      dbId: number;
      name: string;
      description: string;
      category: TemplateCategory;
      isShared: boolean;
      canDelete: boolean;
      widgets: PresetWidgetTemplate[];
    }>
  >([]);
  const [templateFilter, setTemplateFilter] = useState<"ALL" | TemplateCategory>("ALL");
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [widgetCounter, setWidgetCounter] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [savedId, setSavedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Live preview data cache keyed by widget ID
  const [previewData, setPreviewData] = useState<Record<string, WidgetPreviewState>>({});
  const previewKeyRef = useRef<Record<string, string>>({});

  // Template picker state
  const [showTemplates, setShowTemplates] = useState(true);
  const [selectedTableKey, setSelectedTableKey] = useState("");
  const [tableColumns, setTableColumns] = useState<ColumnInfo[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(false);

  // Widget config panel: columns for the selected widget's data source
  const [widgetColumns, setWidgetColumns] = useState<ColumnInfo[]>([]);
  const [loadingWidgetColumns, setLoadingWidgetColumns] = useState(false);

  // Distinct values for filter dropdown
  const [distinctValues, setDistinctValues] = useState<string[]>([]);
  const [loadingDistinctValues, setLoadingDistinctValues] = useState(false);

  const { width, containerRef } = useContainerWidth();
  const activeColsRef = useRef<number>(12);

  const selectedWidget = widgets.find((w) => w.id === selectedWidgetId) ?? null;

  const TEMPLATES: TemplateOption[] = [
    { id: "overview", icon: "LayoutDashboard", label: "Quick Overview", desc: "KPI cards + 1 chart + table. Cocok untuk lihat data sekilas.", layout: "overview" },
    { id: "deep", icon: "TrendingUp", label: "Deep Analysis", desc: "KPI + bar + pie + trend. Cocok untuk analisa mendalam.", layout: "deep" },
    { id: "table", icon: "Table2", label: "Table Explorer", desc: "Full table + filter + row count. Cocok eksplorasi data.", layout: "table" },
    { id: "custom", icon: "PenTool", label: "Custom", desc: "Mulai dari grid kosong, tambah widget manual.", layout: "custom" },
  ];

  /* ── Unsaved changes guard & Undo/Redo keyboard shortcuts (Paket 4) ── */
  useEffect(() => {
    if (widgets.length > 0) setIsDirty(true);
  }, [widgets]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo]);

  /* ── Fetch tables & templates on mount ── */
  useEffect(() => {
    authFetch("/api/lakehouse/tables")
      .then((r) => r.json())
      .then((data: TableOption[]) => {
        if (Array.isArray(data)) setTables(data);
      })
      .catch(() => {});
    authFetch("/api/dashboard-templates")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.presets && Array.isArray(data.presets)) setPresets(data.presets);
        if (data?.templates && Array.isArray(data.templates)) setSavedTemplates(data.templates);
      })
      .catch(() => {});
  }, []);

  /* ── Fetch column schema for selected table ── */
  const fetchTableSchema = useCallback(async (tableKey: string) => {
    const [layer, ...rest] = tableKey.split("/");
    const tableName = rest.join("/");
    if (!layer || !tableName) return;

    setLoadingColumns(true);
    try {
      const res = await authFetch(`/api/lakehouse/${layer}/${tableName}/schema`);
      if (!res.ok) throw new Error("Schema fetch failed");
      const data = await res.json();
      const columns: ColumnInfo[] = (data.columns || []).map((c: any) => ({
        name: c.name,
        type: detectColumnType(c.name, c.type),
        pgType: c.type || "TEXT",
        sampleCount: 0,
      }));
      setTableColumns(columns);
    } catch {
      setTableColumns([]);
    } finally {
      setLoadingColumns(false);
    }
  }, []);

  /* ── Fetch column schema for widget config panel ── */
  const fetchWidgetColumns = useCallback(async (tableKey: string) => {
    const [layer, ...rest] = tableKey.split("/");
    const tableName = rest.join("/");
    if (!layer || !tableName) {
      setWidgetColumns([]);
      return;
    }

    setLoadingWidgetColumns(true);
    try {
      const res = await authFetch(`/api/lakehouse/${layer}/${tableName}/schema`);
      if (!res.ok) throw new Error("Schema fetch failed");
      const data = await res.json();
      const columns: ColumnInfo[] = (data.columns || []).map((c: any) => ({
        name: c.name,
        type: detectColumnType(c.name, c.type),
        pgType: c.type || "TEXT",
        sampleCount: 0,
      }));
      setWidgetColumns(columns);
    } catch {
      setWidgetColumns([]);
    } finally {
      setLoadingWidgetColumns(false);
    }
  }, []);

  // Fetch widget columns when selected widget's data source changes
  useEffect(() => {
    if (selectedWidget?.config?.dataSource) {
      fetchWidgetColumns(selectedWidget.config.dataSource);
    } else {
      setWidgetColumns([]);
    }
  }, [selectedWidget?.config?.dataSource, fetchWidgetColumns]);

  /* ── Fetch distinct values for filter column ── */
  const fetchDistinctValues = useCallback(async (dataSource: string, column: string) => {
    if (!dataSource || !column) {
      setDistinctValues([]);
      return;
    }
    const [layer, ...rest] = dataSource.split("/");
    const tableName = rest.join("/");
    if (!layer || !tableName) return;

    setLoadingDistinctValues(true);
    try {
      const res = await authFetch(`/api/lakehouse/${layer}/${tableName}/distinct?column=${encodeURIComponent(column)}&limit=100`);
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setDistinctValues(data.values || []);
    } catch {
      setDistinctValues([]);
    } finally {
      setLoadingDistinctValues(false);
    }
  }, []);

  // Fetch distinct values when filter column changes
  useEffect(() => {
    if (selectedWidget?.config?.dataSource && selectedWidget?.config?.filterField) {
      fetchDistinctValues(selectedWidget.config.dataSource, selectedWidget.config.filterField);
    } else {
      setDistinctValues([]);
    }
  }, [selectedWidget?.config?.dataSource, selectedWidget?.config?.filterField, fetchDistinctValues]);

  /* ── Detect column category from name + type ── */
  function detectColumnType(name: string, pgType: string): string {
    const dt = (pgType || "").toLowerCase();
    const n = name.toLowerCase();

    // Categorical override: int columns that are IDs/codes, not metrics
    const categoricalNames = [
      "category", "type", "status", "class", "tier", "region", "brand", "vendor",
      "store", "size", "volume", "direction", "currency",
    ];
    const categoricalPatterns = [
      /_id$/, /_no$/, /_account$/, /_code$/, /_key$/, /^id$/,
    ];
    const isCategorical = categoricalNames.some(k => n.includes(k)) ||
      categoricalPatterns.some(p => p.test(n));
    if (isCategorical) return "categorical";

    if (dt.includes("int") || dt.includes("float") || dt.includes("double") || dt.includes("numeric") || dt.includes("decimal"))
      return "numeric";
    if (dt.includes("timestamp") || dt.includes("date"))
      return "date";

    return "text";
  }

  /* ── Generate widgets based on template + column analysis ── */
  const generateWidgets = useCallback(
    (tableKey: string, columns: ColumnInfo[], template: TemplateOption) => {
      const [layer, ...rest] = tableKey.split("/");
      const tableName = rest.join("/");
      const dataSource = `${layer}/${tableName}`;
      const numCols = columns.filter((c) => c.type === "numeric");
      const catCols = columns.filter((c) => c.type === "categorical" || c.type === "text");
      const dateCols = columns.filter((c) => c.type === "date");

      const widgets: Widget[] = [];

      if (template.layout === "overview") {
        // Row 1: KPI cards (up to 3 numeric columns; sensor metrics use AVG instead of SUM)
        const topMetrics = numCols.slice(0, 3);
        topMetrics.forEach((col, i) => {
          const agg = isContinuousSensorMetric(col.name) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "KPI",
            title: `${agg === "AVG" ? "Rata-rata" : "Total"} ${col.name.replace(/_/g, " ")}`,
            gridX: i * 4, gridY: 0, gridW: 4, gridH: 2,
            config: { ...DEFAULT_CONFIG, dataSource, xField: col.name, yField: agg, kpiField: col.name, aggregation: agg, color: GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length] },
          });
        });
        // Row 2: Bar chart (categorical vs first numeric)
        if (catCols.length > 0 && numCols.length > 0) {
          const agg = isContinuousSensorMetric(numCols[0].name) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "BAR",
            title: `${numCols[0].name.replace(/_/g, " ")} by ${catCols[0].name.replace(/_/g, " ")}`,
            gridX: 0, gridY: 2, gridW: 6, gridH: 4,
            config: { ...DEFAULT_CONFIG, dataSource, xField: catCols[0].name, yField: numCols[0].name, aggregation: agg, color: GAUNG_CHART_COLORS[0] },
          });
        }
        // Row 2 right: Table
        widgets.push({
          id: generateWidgetId(),
          type: "TABLE",
          title: "Data Preview",
          gridX: 6, gridY: 2, gridW: 6, gridH: 4,
          config: { ...DEFAULT_CONFIG, dataSource, xField: "", yField: "", color: GAUNG_CHART_COLORS[0] },
        });
      } else if (template.layout === "deep") {
        // KPI header row (sensor metrics use AVG instead of SUM)
        const topMetrics = numCols.slice(0, 4);
        topMetrics.forEach((col, i) => {
          const agg = isContinuousSensorMetric(col.name) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "KPI",
            title: `${agg === "AVG" ? "Rata-rata" : "Total"} ${col.name.replace(/_/g, " ")}`,
            gridX: i * 3, gridY: 0, gridW: 3, gridH: 2,
            config: { ...DEFAULT_CONFIG, dataSource, xField: col.name, yField: agg, kpiField: col.name, aggregation: agg, color: GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length] },
          });
        });
        // Bar chart
        if (catCols.length > 0 && numCols.length > 0) {
          const agg = isContinuousSensorMetric(numCols[0].name) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "BAR",
            title: `${numCols[0].name.replace(/_/g, " ")} by ${catCols[0].name.replace(/_/g, " ")}`,
            gridX: 0, gridY: 2, gridW: 6, gridH: 4,
            config: { ...DEFAULT_CONFIG, dataSource, xField: catCols[0].name, yField: numCols[0].name, aggregation: agg, color: GAUNG_CHART_COLORS[0] },
          });
        }
        // Pie chart
        if (catCols.length > 0 && numCols.length > 0) {
          const pieY = numCols.length > 1 ? numCols[1].name : numCols[0].name;
          const agg = isContinuousSensorMetric(pieY) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "PIE",
            title: `${catCols[0].name.replace(/_/g, " ")} Distribution`,
            gridX: 6, gridY: 2, gridW: 6, gridH: 4,
            config: { ...DEFAULT_CONFIG, dataSource, xField: catCols[0].name, yField: pieY, aggregation: agg, color: GAUNG_CHART_COLORS[2] },
          });
        }
        // Trend line (date)
        if (dateCols.length > 0 && numCols.length > 0) {
          const agg = isContinuousSensorMetric(numCols[0].name) ? "AVG" : "SUM";
          widgets.push({
            id: generateWidgetId(),
            type: "LINE",
            title: `${numCols[0].name.replace(/_/g, " ")} Trend`,
            gridX: 0, gridY: 6, gridW: 12, gridH: 4,
            config: { ...DEFAULT_CONFIG, dataSource, xField: dateCols[0].name, yField: numCols[0].name, aggregation: agg, color: GAUNG_CHART_COLORS[4] },
          });
        }
      } else if (template.layout === "table") {
        // Row count KPI
        widgets.push({
          id: generateWidgetId(),
          type: "KPI",
          title: "Total Rows",
          gridX: 0, gridY: 0, gridW: 3, gridH: 2,
          config: { ...DEFAULT_CONFIG, dataSource, xField: "COUNT(*)", yField: "", kpiField: "*", aggregation: "COUNT", color: GAUNG_CHART_COLORS[0] },
        });
        // Table structure summary card (avoids invalid SQL from non-column literal)
        widgets.push({
          id: generateWidgetId(),
          type: "TEXT",
          title: "Ringkasan Struktur Tabel",
          gridX: 3, gridY: 0, gridW: 9, gridH: 2,
          config: {
            ...DEFAULT_CONFIG,
            content: `Tabel: ${tableName}\nTotal Kolom: ${columns.length} (${numCols.length} numerik, ${dateCols.length} tanggal)`,
          },
        });
        // Full table
        widgets.push({
          id: generateWidgetId(),
          type: "TABLE",
          title: "Data Table",
          gridX: 0, gridY: 2, gridW: 12, gridH: 6,
          config: { ...DEFAULT_CONFIG, dataSource, xField: "", yField: "", color: GAUNG_CHART_COLORS[4] },
        });
      }

      previewKeyRef.current = {};
      setPreviewData({});
      setWidgets(widgets);
      setWidgetCounter(widgets.length);
      setSelectedWidgetId(null);
      setShowTemplates(false);

      // Auto-name
      if (!name) {
        const tblLabel = tables.find((t) => `${t.layer}/${t.tableName}` === tableKey)?.displayName || tableName;
        setName(`${tblLabel} ${template.label}`);
      }
    },
    [name, tables],
  );

  /* ── Add widget (smart placement) ── */
  const addWidget = useCallback(
    (type: WidgetType) => {
      const next = widgetCounter + 1;
      setWidgetCounter(next);

      const maxY = Math.max(
        0,
        ...widgets.map((w) => (Number.isFinite(w.gridY) ? w.gridY + w.gridH : 0))
      );
      const w = newWidget(type, next);
      w.gridY = maxY;
      w.gridX = 0;
      w.gridW = type === "KPI" ? 3 : type === "TABLE" ? 6 : type === "TEXT" ? 4 : 4;
      w.gridH = type === "KPI" ? 2 : type === "TABLE" ? 4 : 3;

      setWidgets((prev) => [...prev, w]);
      setSelectedWidgetId(w.id);
    },
    [widgets, widgetCounter]
  );

  /* ── Quick Arrange ── */
  const autoArrange = useCallback(() => {
    setWidgets((prev) => {
      let y = 0;
      return prev.map((w, i) => {
        const placed = { ...w, gridX: (i % 3) * 4, gridY: y };
        if ((i + 1) % 3 === 0) y += 3;
        return placed;
      });
    });
  }, []);

  const stackVertical = useCallback(() => {
    setWidgets((prev) => {
      let y = 0;
      return prev.map((w) => {
        const placed = { ...w, gridX: 0, gridW: 12, gridY: y };
        y += w.gridH;
        return placed;
      });
    });
  }, []);

  /* ── Update widget field ── */
  const updateWidget = useCallback(
    (id: string, updates: Partial<Widget>) => {
      setWidgets((prev) =>
        prev.map((w) => (w.id === id ? { ...w, ...updates } : w))
      );
    },
    []
  );

  /* ── Update widget config (deep merge) ── */
  const updateWidgetConfig = useCallback(
    (id: string, updates: Partial<WidgetConfig>) => {
      setWidgets((prev) =>
        prev.map((w) =>
          w.id === id ? { ...w, config: { ...w.config, ...updates } } : w
        )
      );
    },
    []
  );

  /* ── Resize widget ── */
  const resizeWidget = useCallback((id: string, w: number, h: number) => {
    setWidgets((prev) =>
      prev.map((widget) =>
        widget.id === id ? { ...widget, gridW: w, gridH: h } : widget
      )
    );
  }, []);

  /* ── Duplicate widget ── */
  const duplicateWidget = useCallback(
    (id: string) => {
      const target = widgets.find((w) => w.id === id);
      if (!target) return;

      const maxY = Math.max(
        0,
        ...widgets.map((w) => (Number.isFinite(w.gridY) ? w.gridY + w.gridH : 0))
      );

      const clone: Widget = {
        ...target,
        id: generateWidgetId(),
        title: `${target.title} (Copy)`,
        gridX: 0,
        gridY: maxY,
        gridW: target.gridW,
        gridH: target.gridH,
        config: {
          ...target.config,
          yFields: Array.isArray(target.config.yFields) ? [...target.config.yFields] : [],
        },
      };

      setWidgets((prev) => [...prev, clone]);
      setWidgetCounter((prev) => prev + 1);
      setSelectedWidgetId(clone.id);
    },
    [widgets]
  );

  /* ── Remove widget ── */
  const removeWidget = useCallback((id: string) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    setSelectedWidgetId((curr) => (curr === id ? null : curr));
  }, []);

  /* ── Layout change handler ── */
  const onLayoutChange = useCallback((layout: readonly any[]) => {
    if (activeColsRef.current !== 12) return;
    setWidgets((prev) =>
      prev.map((w) => {
        const item = layout.find((l: any) => l.i === w.id);
        return item ? { ...w, gridX: item.x, gridY: item.y, gridW: item.w, gridH: item.h } : w;
      })
    );
  }, []);

  /* ── Edit mode: load existing dashboard ── */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (!editId) return;
    const id = parseInt(editId);
    if (isNaN(id)) return;

    setEditingId(id);
    authFetch("/api/dashboards/" + id)
      .then((r) => r.json())
      .then((data) => {
        if (data && data.name) {
          setName(data.name);
          if (data.widgets && Array.isArray(data.widgets)) {
            const loaded: Widget[] = data.widgets.map((w: any) => {
              let parsed: Partial<WidgetConfig> & { layer?: string; table?: string } = {};
              if (typeof w.config === "string") {
                try {
                  parsed = JSON.parse(w.config) || {};
                } catch {
                  parsed = {};
                }
              } else if (w.config && typeof w.config === "object") {
                parsed = w.config;
              }
              const merged: WidgetConfig = { ...DEFAULT_CONFIG, ...parsed };
              if (!merged.dataSource && parsed.layer && parsed.table) {
                merged.dataSource = `${parsed.layer}/${parsed.table}`;
              }
              return {
                id: "widget-" + w.id,
                type: w.type as WidgetType,
                title: w.title,
                gridX: w.gridX || 0,
                gridY: w.gridY || 0,
                gridW: w.gridW || 4,
                gridH: w.gridH || 3,
                config: merged,
              };
            });
            previewKeyRef.current = {};
            setPreviewData({});
            setWidgets(loaded);
            setWidgetCounter(data.widgets.length);
            setSelectedTableKey("");
            setShowTemplates(false);
          }
        }
      })
      .catch(() => {});
  }, []);

  /* ── Live Data Preview directly inside Builder Canvas ── */
  useEffect(() => {
    const currentIds = new Set(widgets.map((w) => w.id));
    for (const cachedId of Object.keys(previewKeyRef.current)) {
      if (!currentIds.has(cachedId)) {
        delete previewKeyRef.current[cachedId];
      }
    }

    const clearedIds: string[] = [];
    const dirty: Array<{ widget: Widget; sig: string }> = [];

    for (const w of widgets) {
      const sig = buildPreviewSignature(w);
      if (!sig) {
        if (previewKeyRef.current[w.id]) {
          delete previewKeyRef.current[w.id];
          clearedIds.push(w.id);
        }
        continue;
      }
      if (previewKeyRef.current[w.id] !== sig) {
        dirty.push({ widget: w, sig });
      }
    }

    if (clearedIds.length > 0) {
      setPreviewData((prev) => {
        const next = { ...prev };
        for (const id of clearedIds) {
          delete next[id];
        }
        return next;
      });
    }

    if (dirty.length === 0) return;

    const timer = setTimeout(async () => {
      for (const item of dirty) {
        previewKeyRef.current[item.widget.id] = item.sig;
      }

      setPreviewData((prev) => {
        const next = { ...prev };
        for (const item of dirty) {
          next[item.widget.id] = {
            rows: prev[item.widget.id]?.rows,
            loading: true,
            error: null,
          };
        }
        return next;
      });

      try {
        if (dirty.length === 1) {
          const { widget, sig } = dirty[0];
          const res = await authFetch("/api/dashboards/preview/data", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              widgetType: widget.type,
              config: widget.config,
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (previewKeyRef.current[widget.id] !== sig) return;
          if (!res.ok) {
            setPreviewData((prev) => ({
              ...prev,
              [widget.id]: {
                rows: [],
                loading: false,
                error: payload.error || "Gagal memuat preview data",
              },
            }));
            return;
          }
          setPreviewData((prev) => ({
            ...prev,
            [widget.id]: {
              rows: Array.isArray(payload.rows) ? payload.rows : [],
              loading: false,
              error: null,
            },
          }));
        } else {
          const res = await authFetch("/api/dashboards/preview/data", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              widgets: dirty.map(({ widget }) => ({
                id: widget.id,
                type: widget.type,
                config: widget.config,
              })),
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            const errMsg = payload.error || "Gagal memuat preview data";
            setPreviewData((prev) => {
              const next = { ...prev };
              for (const { widget, sig } of dirty) {
                if (previewKeyRef.current[widget.id] !== sig) continue;
                next[widget.id] = { rows: [], loading: false, error: errMsg };
              }
              return next;
            });
            return;
          }
          const results = (payload.results || {}) as Record<
            string,
            { rows?: Record<string, unknown>[]; error?: string }
          >;
          setPreviewData((prev) => {
            const next = { ...prev };
            for (const { widget, sig } of dirty) {
              if (previewKeyRef.current[widget.id] !== sig) continue;
              const entry = results[widget.id];
              next[widget.id] = {
                rows: Array.isArray(entry?.rows) ? entry.rows : [],
                loading: false,
                error: entry?.error || null,
              };
            }
            return next;
          });
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "Gagal memuat preview data";
        setPreviewData((prev) => {
          const next = { ...prev };
          for (const { widget, sig } of dirty) {
            if (previewKeyRef.current[widget.id] !== sig) continue;
            next[widget.id] = { rows: [], loading: false, error: errMsg };
          }
          return next;
        });
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [widgets]);

  /* ── Save ── */
  const handleSave = async () => {
    if (!name.trim()) {
      setSaveMessage("Please enter a dashboard name");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      let id: number;

      if (editingId) {
        id = editingId;
        const putRes = await authFetch("/api/dashboards/" + id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            widgets: widgets.map((w) => ({
              type: w.type,
              title: w.title,
              config: w.config,
              gridX: w.gridX,
              gridY: w.gridY,
              gridW: w.gridW,
              gridH: w.gridH,
            })),
          }),
        });
        if (!putRes.ok) {
          const err = await putRes.json();
          throw new Error(err.error || "Failed to update dashboard");
        }
        setSaveMessage("✅ Dashboard updated!");
      } else {
        const createRes = await authFetch("/api/dashboards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        });
        if (!createRes.ok) {
          const err = await createRes.json();
          throw new Error(err.error || "Failed to create dashboard");
        }
        const created = await createRes.json();
        id = created.id;

        const putRes = await authFetch("/api/dashboards/" + id, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            widgets: widgets.map((w) => ({
              type: w.type,
              title: w.title,
              config: w.config,
              gridX: w.gridX,
              gridY: w.gridY,
              gridW: w.gridW,
              gridH: w.gridH,
            })),
          }),
        });
        if (!putRes.ok) {
          const err = await putRes.json();
          throw new Error(err.error || "Failed to save widgets");
        }
        setSaveMessage("✅ Dashboard saved!");
      }
      setSavedId(id);
      setIsDirty(false);
    } catch (e: any) {
      setSaveMessage("❌ " + e.message);
    } finally {
      setSaving(false);
    }
  };

  /* ── 12-column grid layout definition ── */
  const gridLayout = widgets.map((w) => ({
    i: w.id,
    x: w.gridX,
    y: w.gridY,
    w: w.gridW,
    h: w.gridH,
    minW: 2,
    minH: 1,
  }));

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      {/* ── Studio Top Toolbar ── */}
      <StudioHeaderBar
        backHref="/dashboards"
        backLabel="Dashboards"
        title="Dashboard Builder"
        badges={
          editingId ? (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]">
              Editing #{editingId}
            </span>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="inline-flex items-center rounded-lg border border-[#DDD6C7] bg-white overflow-hidden">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="p-2 text-[#57534A] hover:bg-[#FAF8F5] hover:text-[#1C1B18] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-0 bg-transparent"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="p-2 text-[#57534A] hover:bg-[#FAF8F5] hover:text-[#1C1B18] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-0 border-l border-[#EAE5DA] bg-transparent"
              >
                <Redo2 size={15} />
              </button>
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setIsDirty(true);
              }}
              placeholder="Dashboard name…"
              className="input bg-white border-[#DDD6C7] text-[#1C1B18] text-sm"
              style={{ width: 240 }}
            />
            <button
              type="button"
              onClick={() => setSaveTemplateOpen(true)}
              disabled={widgets.length === 0}
              title="Simpan layout ini sebagai template yang dapat dipakai ulang"
              className="btn btn-secondary text-xs inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <BookmarkPlus style={{ width: 14, height: 14 }} />
              Simpan Template
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D5C46] hover:bg-[#127358] disabled:opacity-60 text-white text-sm font-medium shadow-xs transition-colors cursor-pointer"
            >
              <Save style={{ width: 15, height: 15 }} />
              {saving ? "Saving…" : editingId ? "Update" : "Save"}
            </button>
            {savedId && (
              <a href={"/dashboards/" + savedId} className="btn btn-secondary">
                <Eye style={{ width: 14, height: 14 }} />
                View
              </a>
            )}
          </div>
        }
      />

      {saveMessage && (
        <div
          className={`mx-6 mt-4 px-4 py-2.5 rounded-lg text-xs font-medium border ${
            saveMessage.includes("✅")
              ? "bg-[#E6F2EE] border-[#BCE3D6] text-[#0D5C46]"
              : "bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]"
          }`}
        >
          {saveMessage.replace("✅ ", "").replace("❌ ", "")}
        </div>
      )}
      {aiNotice && (
        <div
          className={`mx-6 mt-3 px-4 py-2.5 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            aiNotice.tone === "ok"
              ? "bg-[#E6F2EE] border-[#BCE3D6] text-[#0D5C46]"
              : "bg-[#FCF5E3] border-[#EAD096] text-[#8F5B14]"
          }`}
        >
          <span>{aiNotice.text}</span>
          <button
            type="button"
            onClick={() => setAiNotice(null)}
            className="text-[11px] underline bg-transparent border-0 cursor-pointer text-inherit"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* ── Left Sidebar: Widget Palette (#FAF8F5) ── */}
        <aside className="w-48 shrink-0 bg-[#FAF8F5] border-r border-[#EAE5DA] p-4">
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 mb-2 rounded-lg text-xs font-semibold text-[#0D5C46] bg-[#E6F2EE] border border-[#BCE3D6] hover:bg-[#d5ebe3] transition-all cursor-pointer"
          >
            <Sparkles size={14} />
            <span>Buat dengan AI</span>
          </button>
          <button
            type="button"
            onClick={() => setAiRecommendOpen(true)}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 mb-4 rounded-lg text-xs font-semibold text-[#8F5B14] bg-[#FCF5E3] border border-[#EAD096] hover:bg-[#f6e8c3] transition-all cursor-pointer"
          >
            <Sparkles size={14} />
            <span>Saran Visual AI</span>
          </button>
          <h2 className="text-[10px] uppercase tracking-widest text-[#6E685C] font-semibold mb-3">
            Widget Palette
          </h2>
          <div className="flex flex-col gap-1.5">
            {PALETTE_ITEMS.map((item) => (
              <button
                key={item.type}
                onClick={() => addWidget(item.type)}
                className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-xs font-medium text-[#57534A] bg-white border border-[#EAE5DA] hover:border-[#0D5C46] hover:text-[#0D5C46] transition-all cursor-pointer"
              >
                <span className="text-[#0D5C46]">
                  {item.icon === "LineChart" ? <LineChart style={{ width: 15, height: 15 }} /> : 
                   item.icon === "BarChart3" ? <BarChart3 style={{ width: 15, height: 15 }} /> :
                   item.icon === "PieChart" ? <PieChart style={{ width: 15, height: 15 }} /> :
                   item.icon === "AreaChart" ? <AreaChart style={{ width: 15, height: 15 }} /> :
                   item.icon === "Gauge" ? <Gauge style={{ width: 15, height: 15 }} /> :
                   item.icon === "Table2" ? <Table2 style={{ width: 15, height: 15 }} /> :
                   <Type style={{ width: 15, height: 15 }} />}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          {widgets.length > 1 && (
            <div className="mt-5 pt-4 border-t border-[#EAE5DA]">
              <h2 className="text-[10px] uppercase tracking-widest text-[#6E685C] font-semibold mb-2">
                Arrange
              </h2>
              <div className="flex gap-1.5">
                <button
                  onClick={autoArrange}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-white border border-[#EAE5DA] text-[#57534A] hover:border-[#0D5C46] hover:text-[#0D5C46] cursor-pointer"
                >
                  <Grid3X3 style={{ width: 12, height: 12 }} /> Grid
                </button>
                <button
                  onClick={stackVertical}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-white border border-[#EAE5DA] text-[#57534A] hover:border-[#0D5C46] hover:text-[#0D5C46] cursor-pointer"
                >
                  <AlignJustify style={{ width: 12, height: 12 }} /> Stack
                </button>
              </div>
              <p className="text-[10px] text-[#6E685C] mt-2 text-center">{widgets.length} widgets</p>
            </div>
          )}
        </aside>

        {/* ── Center Workspace: Dotted Light Studio Canvas ── */}
        <div ref={containerRef} className="flex-1 min-w-0 studio-canvas p-6 overflow-auto">
          {showTemplates && (
            <div className="bg-white rounded-xl border border-[#EAE5DA] shadow-xs p-6 mb-4">
              <div className="mb-5">
                <h2
                  className="text-xl text-[#1C1B18] m-0 mb-1.5"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Mulai dari Data
                </h2>
                <p className="text-[#57534A] text-xs m-0">
                  Pilih tabel lakehouse, lalu pilih template — widget auto-generated berdasarkan struktur data
                </p>
              </div>
              <div className="select-wrap" style={{ maxWidth: 420, marginBottom: 16 }}>
                <select value={selectedTableKey} onChange={(e) => { setSelectedTableKey(e.target.value); if (e.target.value) fetchTableSchema(e.target.value); }}>
                  <option value="">Pilih tabel lakehouse…</option>
                  {tables.map((t) => <option key={t.layer + "/" + t.tableName} value={t.layer + "/" + t.tableName}>{t.displayName || t.tableName} ({t.layer} · {t.rowsCount || 0} rows)</option>)}
                </select>
              </div>
              {loadingColumns && <div className="skeleton" style={{ width: 200, height: 16, borderRadius: "var(--radius-sm)" }} />}
              {!loadingColumns && tableColumns.length > 0 && (
                <div>
                  <p className="text-[11px] text-[#6E685C] mb-3">
                    {tableColumns.length} columns · {tableColumns.filter(c => c.type === "numeric").length} numeric · {tableColumns.filter(c => c.type === "date").length} date
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {TEMPLATES.map((tmpl) => (
                      <button
                        key={tmpl.id}
                        onClick={() => generateWidgets(selectedTableKey, tableColumns, tmpl)}
                        className="p-4 text-left cursor-pointer rounded-xl bg-[#FAF8F5] border border-[#EAE5DA] hover:border-[#0D5C46] hover:bg-white transition-all"
                      >
                        <div className="text-[#0D5C46] mb-2">
                          {tmpl.icon === "LayoutDashboard" ? <LayoutDashboard size={20} /> : 
                           tmpl.icon === "TrendingUp" ? <TrendingUp size={20} /> : 
                           tmpl.icon === "Table2" ? <Table2 size={20} /> : <PenTool size={20} />}
                        </div>
                        <div className="text-sm font-medium text-[#1C1B18]" style={{ fontFamily: "var(--font-display)" }}>{tmpl.label}</div>
                        <div className="text-[11px] text-[#6E685C] mt-1 leading-relaxed">{tmpl.desc}</div>
                      </button>
                    ))}
                  </div>

                  {/* Preset Gallery & Saved Templates */}
                  <div className="mt-6 pt-5 border-t border-[#EAE5DA]">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                      <div className="text-xs font-semibold text-[#1C1B18]">
                        Galeri Preset Industri &amp; Template Tim
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(["ALL", "IOT", "SALES", "QUALITY", "CUSTOM"] as const).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTemplateFilter(cat)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer transition-all ${
                              templateFilter === cat
                                ? "bg-[#0D5C46] text-white border-[#0D5C46]"
                                : "bg-white text-[#57534A] border-[#DDD6C7] hover:border-[#0D5C46]"
                            }`}
                          >
                            {cat === "ALL" ? "Semua" : cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {presets
                        .filter((p) => templateFilter === "ALL" || p.category === templateFilter)
                        .map((preset) => {
                          const schemaCols = tableColumns.map((c) => ({
                            name: c.name,
                            type: c.pgType || c.type,
                          }));
                          const check = bindPresetToTable(preset, schemaCols, selectedTableKey);
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              disabled={!check.compatible}
                              onClick={() => {
                                if (!check.compatible) return;
                                const mapped: Widget[] = check.widgets.map((w) => ({
                                  id: generateWidgetId(),
                                  type: w.type as WidgetType,
                                  title: w.title,
                                  gridX: w.gridX,
                                  gridY: w.gridY,
                                  gridW: w.gridW,
                                  gridH: w.gridH,
                                  config: { ...DEFAULT_CONFIG, ...w.config },
                                }));
                                previewKeyRef.current = {};
                                setPreviewData({});
                                setWidgets(mapped);
                                setShowTemplates(false);
                                if (!name.trim()) {
                                  const tblLabel =
                                    tables.find((t) => `${t.layer}/${t.tableName}` === selectedTableKey)?.displayName ||
                                    selectedTableKey.split("/").slice(1).join("/");
                                  setName(`${preset.name} — ${tblLabel}`);
                                }
                              }}
                              className={`p-4 text-left rounded-xl border transition-all ${
                                check.compatible
                                  ? "bg-white border-[#EAE5DA] hover:border-[#0D5C46] cursor-pointer"
                                  : "bg-[#FAF8F5] border-[#EAE5DA] opacity-60 cursor-not-allowed"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E6F2EE] text-[#0D5C46]">
                                  {preset.category}
                                </span>
                                <span
                                  className={`text-[10px] font-medium ${
                                    check.compatible ? "text-[#0D5C46]" : "text-[#B42318]"
                                  }`}
                                >
                                  {check.compatible
                                    ? "Cocok"
                                    : `Kurang ${check.missingSlots.join(", ")}`}
                                </span>
                              </div>
                              <div className="text-sm font-medium text-[#1C1B18]">
                                {preset.name}
                              </div>
                              <div className="text-[11px] text-[#6E685C] mt-1 leading-relaxed">
                                {preset.description}
                              </div>
                            </button>
                          );
                        })}

                      {savedTemplates
                        .filter((t) => templateFilter === "ALL" || t.category === templateFilter)
                        .map((tmpl) => (
                          <div
                            key={tmpl.id}
                            className="p-4 rounded-xl bg-white border border-[#EAE5DA] hover:border-[#0D5C46] transition-all flex flex-col justify-between gap-2"
                          >
                            <div
                              className="cursor-pointer"
                              onClick={() => {
                                const inst = instantiateSavedTemplate(tmpl.widgets, selectedTableKey);
                                const mapped: Widget[] = inst.map((w) => ({
                                  id: generateWidgetId(),
                                  type: w.type as WidgetType,
                                  title: w.title,
                                  gridX: w.gridX,
                                  gridY: w.gridY,
                                  gridW: w.gridW,
                                  gridH: w.gridH,
                                  config: { ...DEFAULT_CONFIG, ...w.config },
                                }));
                                previewKeyRef.current = {};
                                setPreviewData({});
                                setWidgets(mapped);
                                setShowTemplates(false);
                                if (!name.trim()) setName(tmpl.name);
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FCF5E3] text-[#8F5B14]">
                                  {tmpl.category}
                                </span>
                                <span className="text-[10px] text-[#6E685C]">
                                  {tmpl.isShared ? "Dibagikan ke Tim" : "Pribadi"}
                                </span>
                              </div>
                              <div className="text-sm font-medium text-[#1C1B18]">{tmpl.name}</div>
                              <div className="text-[11px] text-[#6E685C] mt-1">
                                {tmpl.description || `${tmpl.widgets.length} widget tersimpan`}
                              </div>
                            </div>
                            {tmpl.canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await authFetch(`/api/dashboard-templates?id=${tmpl.dbId}`, {
                                    method: "DELETE",
                                  });
                                  if (res.ok) {
                                    setSavedTemplates((prev) => prev.filter((item) => item.id !== tmpl.id));
                                  }
                                }}
                                className="self-end text-[11px] text-[#B42318] hover:underline bg-transparent border-0 cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          {!showTemplates && (
            <div style={{ minHeight: 460 }}>
              {widgets.length === 0 ? (
                <div className="empty-state bg-white/80 rounded-xl border border-dashed border-[#DDD6C7] p-12">
                  <h3 className="text-[#1C1B18]">Tambahkan widget</h3>
                  <p className="text-[#6E685C] text-xs">Pilih widget dari palette atau kembali ke template</p>
                  <button onClick={() => setShowTemplates(true)} className="btn btn-secondary text-xs">← Kembali ke template</button>
                </div>
              ) : (
                <Responsive
                  className="layout"
                  width={Math.max(320, (width || 960) - 48)}
                  layouts={{ lg: gridLayout, md: gridLayout, sm: gridLayout }}
                  breakpoints={{ lg: 1024, md: 520, sm: 420, xs: 320, xxs: 0 }}
                  cols={{ lg: 12, md: 12, sm: 12, xs: 6, xxs: 4 }}
                  rowHeight={90}
                  onBreakpointChange={(_bp, newCols) => { activeColsRef.current = newCols; }}
                  onLayoutChange={(layout) => onLayoutChange(layout)}
                  dragConfig={{ enabled: true, handle: ".drag-handle" }}
                  resizeConfig={{ enabled: true }}
                  margin={[10, 10]}
                >
                  {widgets.map((w) => (
                    <div
                      key={w.id}
                      onClick={() => setSelectedWidgetId(w.id)}
                      className={`bg-white rounded-xl overflow-hidden transition-all ${
                        selectedWidgetId === w.id
                          ? "border-2 border-[#0D5C46] ring-2 ring-[#E6F2EE] shadow-md"
                          : "border border-[#EAE5DA] hover:border-[#DDD6C7] shadow-xs"
                      }`}
                    >
                      <div
                        className="drag-handle flex items-center justify-between px-3 py-2 border-b border-[#EAE5DA] bg-[#FAF8F5] cursor-grab"
                      >
                        <span className="text-xs font-medium text-[#1C1B18] truncate">{w.title}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#F4F0E8] text-[#57534A] border border-[#EAE5DA]">
                            {WIDGET_TYPE_LABELS[w.type]}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); duplicateWidget(w.id); }}
                            title="Duplicate widget"
                            aria-label="Duplicate widget"
                            className="text-[#6E685C] hover:text-[#0D5C46] bg-transparent border-0 cursor-pointer p-0"
                          >
                            <Copy style={{ width: 12, height: 12 }} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removeWidget(w.id); }}
                            title="Remove widget"
                            aria-label="Remove widget"
                            className="text-[#6E685C] hover:text-[#B42318] bg-transparent border-0 cursor-pointer p-0"
                          >
                            <Trash2 style={{ width: 12, height: 12 }} />
                          </button>
                        </div>
                      </div>
                      <div style={{ padding: 6, height: "calc(100% - 37px)" }}>
                        <WidgetRenderer
                          type={w.type}
                          title={w.title}
                          config={w.config}
                          rows={previewData[w.id]?.rows}
                          loading={previewData[w.id]?.loading}
                          error={previewData[w.id]?.error}
                          compact={true}
                        />
                      </div>
                    </div>
                  ))}
                </Responsive>
              )}
            </div>
          )}
        </div>

        {/* ── Right Sidebar: Widget Config (#FAF8F5) ── */}
        {selectedWidget && (
          <aside className="w-76 shrink-0 bg-[#FAF8F5] border-l border-[#EAE5DA] p-4 overflow-y-auto">
            <h2 className="text-[10px] uppercase tracking-widest text-[#6E685C] font-semibold mb-3">
              Widget Config
            </h2>
            <div className="bg-white rounded-xl border border-[#EAE5DA] p-3.5 max-h-[calc(100vh-160px)] overflow-y-auto">
              <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Title</span>
                <input type="text" value={selectedWidget.title} onChange={(e) => updateWidget(selectedWidget.id, { title: e.target.value })} className="input" style={{ fontSize: 12, padding: "7px 10px" }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Type</span>
                <div className="select-wrap">
                  <select value={selectedWidget.type} onChange={(e) => updateWidget(selectedWidget.id, { type: e.target.value as WidgetType })} style={{ fontSize: 12, padding: "7px 10px" }}>
                    {PALETTE_ITEMS.map(p => <option key={p.type} value={p.type}>{p.label}</option>)}
                  </select>
                </div>
              </label>
              {/* Data Source (not required for TEXT) */}
              {selectedWidget.type !== "TEXT" && (
                <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                  <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Data Source</span>
                  <div className="select-wrap">
                    <select value={selectedWidget.config.dataSource} onChange={(e) => updateWidgetConfig(selectedWidget.id, { dataSource: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                      <option value="">Pilih sumber…</option>
                      {tables.map(t => <option key={t.layer + "/" + t.tableName} value={t.layer + "/" + t.tableName}>{t.displayName || t.tableName}</option>)}
                    </select>
                  </div>
                </label>
              )}

              {/* TEXT-specific config */}
              {selectedWidget.type === "TEXT" && (
                <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
                  <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 8 }}>Text Content</p>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Catatan / Narasi / Analisis</span>
                    <textarea
                      rows={6}
                      value={selectedWidget.config.content || ""}
                      onChange={(e) => updateWidgetConfig(selectedWidget.id, { content: e.target.value })}
                      placeholder="Tulis ringkasan data, petunjuk pembacaan, atau highlight kesimpulan di sini..."
                      className="input"
                      style={{ fontSize: 12, padding: "8px 10px", resize: "vertical", minHeight: 110, lineHeight: 1.5 }}
                    />
                  </label>
                  <p style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 6, marginBottom: 0 }}>
                    💡 Tips: Paragraf dan baris baru akan dipertahankan pada tampilan dashboard.
                  </p>
                </div>
              )}

              {/* KPI-specific config */}
              {selectedWidget.type === "KPI" && widgetColumns.length > 0 && (
                <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
                  <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 10 }}>KPI Settings</p>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Value Column</span>
                    <div className="select-wrap">
                      <select value={selectedWidget.config.kpiField} onChange={(e) => updateWidgetConfig(selectedWidget.id, { kpiField: e.target.value, xField: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                        <option value="">Pilih kolom…</option>
                        {widgetColumns.filter(c => c.type === "numeric" || c.type === "date").map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                        {widgetColumns.filter(c => c.type === "text" || c.type === "categorical").map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                      </select>
                    </div>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Aggregation</span>
                    <div className="select-wrap">
                      <select value={selectedWidget.config.aggregation} onChange={(e) => updateWidgetConfig(selectedWidget.id, { aggregation: e.target.value, yField: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                        <option value="SUM">SUM — Total</option>
                        <option value="AVG">AVG — Rata-rata</option>
                        <option value="COUNT">COUNT — Jumlah baris</option>
                        <option value="MIN">MIN — Minimum</option>
                        <option value="MAX">MAX — Maksimum</option>
                      </select>
                    </div>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 0 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Group By (optional)</span>
                    <div className="select-wrap">
                      <select value={selectedWidget.config.groupBy} onChange={(e) => updateWidgetConfig(selectedWidget.id, { groupBy: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                        <option value="">Tanpa group</option>
                        {widgetColumns.filter(c => c.type === "categorical" || c.type === "text").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                  </label>
                </div>
              )}
              {/* Chart axis fields */}
              {selectedWidget.type !== "KPI" && selectedWidget.type !== "TEXT" && widgetColumns.length > 0 && (
                <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
                  <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 10 }}>
                    {selectedWidget.type === "TABLE" ? "Columns" : "Axis Fields"}
                  </p>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      {selectedWidget.type === "PIE" ? "Labels" : selectedWidget.type === "TABLE" ? "Show columns" : "X-axis"}
                    </span>
                    <div className="select-wrap">
                      <select value={selectedWidget.config.xField} onChange={(e) => updateWidgetConfig(selectedWidget.id, { xField: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                        <option value="">Pilih kolom…</option>
                        {selectedWidget.type === "LINE" || selectedWidget.type === "AREA" 
                          ? widgetColumns.filter(c => c.type === "date" || c.type === "numeric").map(c => <option key={c.name} value={c.name}>{c.name}</option>)
                          : widgetColumns.filter(c => c.type !== "date").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                  </label>
                  {selectedWidget.type !== "TABLE" && (
                    <>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                        <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Aggregation</span>
                        <div className="select-wrap">
                          <select
                            value={selectedWidget.config.aggregation}
                            onChange={(e) => updateWidgetConfig(selectedWidget.id, { aggregation: e.target.value })}
                            style={{ fontSize: 12, padding: "7px 10px" }}
                          >
                            <option value="COUNT">COUNT — Jumlah baris</option>
                            <option value="SUM">SUM — Total</option>
                            <option value="AVG">AVG — Rata-rata</option>
                            <option value="MIN">MIN — Minimum</option>
                            <option value="MAX">MAX — Maksimum</option>
                          </select>
                        </div>
                      </label>
                      {selectedWidget.config.aggregation !== "COUNT" && (
                        <div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                              {selectedWidget.type === "PIE" ? "Value (Y-axis)" : "Value / Multi-Series (Y-axis)"}
                            </span>
                            {selectedWidget.type !== "PIE" && (
                              <span style={{ fontSize: 10, color: "#0D5C46" }}>Pilih ≥ 1 metrik</span>
                            )}
                          </div>
                          {selectedWidget.type === "PIE" ? (
                            <div className="select-wrap">
                              <select
                                value={selectedWidget.config.yField}
                                onChange={(e) => updateWidgetConfig(selectedWidget.id, { yField: e.target.value, yFields: [e.target.value] })}
                                style={{ fontSize: 12, padding: "7px 10px" }}
                              >
                                <option value="">Pilih kolom…</option>
                                {widgetColumns.filter(c => c.type === "numeric").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                              </select>
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "var(--bg-surface)", padding: 8, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)", maxHeight: 130, overflowY: "auto" }}>
                              {widgetColumns.filter(c => c.type === "numeric").map((col) => {
                                const activeList = Array.isArray(selectedWidget.config.yFields) && selectedWidget.config.yFields.length > 0
                                  ? selectedWidget.config.yFields
                                  : selectedWidget.config.yField ? [selectedWidget.config.yField] : [];
                                const isChecked = activeList.includes(col.name);
                                return (
                                  <label key={col.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer", color: isChecked ? "#0D5C46" : "var(--text-primary)" }}>
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        let updated: string[];
                                        if (e.target.checked) {
                                          updated = [...activeList, col.name];
                                        } else {
                                          updated = activeList.filter(k => k !== col.name);
                                        }
                                        updateWidgetConfig(selectedWidget.id, {
                                          yFields: updated,
                                          yField: updated[0] || "",
                                        });
                                      }}
                                      style={{ accentColor: "#0D5C46", cursor: "pointer" }}
                                    />
                                    <span>{col.name}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Universal Filter (WHERE) for ALL Data Widget Types */}
              {selectedWidget.type !== "TEXT" && widgetColumns.length > 0 && (
                <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
                  <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 8 }}>Filter (WHERE)</p>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Column</span>
                      <div className="select-wrap">
                        <select value={selectedWidget.config.filterField} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterField: e.target.value, filterValue: "" })} style={{ fontSize: 11, padding: "5px 8px" }}>
                          <option value="">All data</option>
                          {widgetColumns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                        </select>
                      </div>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Value</span>
                      {selectedWidget.config.filterField ? (
                        loadingDistinctValues ? (
                          <span style={{ fontSize: 11, color: "var(--text-muted)", padding: "5px 8px" }}>Loading…</span>
                        ) : distinctValues.length > 0 ? (
                          <div className="select-wrap">
                            <select value={selectedWidget.config.filterValue} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterValue: e.target.value })} style={{ fontSize: 11, padding: "5px 8px" }}>
                              <option value="">All</option>
                              {distinctValues.map(v => <option key={v} value={String(v)}>{String(v)}</option>)}
                            </select>
                          </div>
                        ) : (
                          <input type="text" value={selectedWidget.config.filterValue} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterValue: e.target.value })} placeholder="Type…" className="input" style={{ fontSize: 11, padding: "5px 8px" }} />
                        )
                      ) : (
                        <input type="text" value="" placeholder="Select column first" disabled className="input" style={{ fontSize: 11, padding: "5px 8px", opacity: 0.4 }} />
                      )}
                    </label>
                  </div>
                </div>
              )}

              {/* Sort (ORDER BY) for Charts & Tables */}
              {selectedWidget.type !== "KPI" && selectedWidget.type !== "TEXT" && widgetColumns.length > 0 && (
                <div className="bg-[#FAF8F5] border border-[#EAE5DA] rounded-lg p-3 mb-2.5">
                  <p className="text-[10px] uppercase tracking-[0.06em] text-[#0D5C46] font-semibold mb-2">
                    Sort (ORDER BY)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Sort By</span>
                      <div className="select-wrap">
                        <select
                          value={selectedWidget.config.sortField || ""}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { sortField: e.target.value })}
                          style={{ fontSize: 11, padding: "5px 8px" }}
                        >
                          <option value="">Default</option>
                          {selectedWidget.type === "TABLE" ? (
                            widgetColumns.map((c) => (
                              <option key={c.name} value={c.name}>
                                {c.name}
                              </option>
                            ))
                          ) : (
                            <>
                              <option value="name">Label (X-axis)</option>
                              <option value="value">Metric Value</option>
                              {Array.isArray(selectedWidget.config.yFields) &&
                                selectedWidget.config.yFields.length > 1 &&
                                selectedWidget.config.yFields.map((yf) => (
                                  <option key={yf} value={yf}>
                                    {yf}
                                  </option>
                                ))}
                            </>
                          )}
                        </select>
                      </div>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Direction</span>
                      <div className="select-wrap">
                        <select
                          value={selectedWidget.config.sortDir || "ASC"}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { sortDir: e.target.value })}
                          style={{ fontSize: 11, padding: "5px 8px" }}
                        >
                          <option value="ASC">ASC ↑ (Terkecil / A-Z)</option>
                          <option value="DESC">DESC ↓ (Terbesar / Z-A)</option>
                        </select>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* Number Formatting (Paket 4) + Chart Variants & BI Controls (Paket 5 & 6) */}
              {selectedWidget.type !== "TEXT" && selectedWidget.type !== "TABLE" && (
                <div className="bg-[#FAF8F5] border border-[#EAE5DA] rounded-lg p-3 mb-2.5">
                  <p className="text-[10px] uppercase tracking-[0.06em] text-[#0D5C46] font-semibold mb-2">
                    Format Angka & Varian
                  </p>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Format</span>
                      <div className="select-wrap">
                        <select
                          value={selectedWidget.config.numberFormat || "standard"}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { numberFormat: e.target.value })}
                          style={{ fontSize: 11, padding: "5px 8px" }}
                        >
                          <option value="standard">Standar (1.250)</option>
                          <option value="compact">Ringkas (1,2 Jt / M)</option>
                          <option value="currency_idr">Rupiah (Rp)</option>
                          <option value="percent">Persentase (%)</option>
                        </select>
                      </div>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Desimal</span>
                      <input
                        type="number"
                        min={0}
                        max={4}
                        value={selectedWidget.config.decimals ?? ""}
                        onChange={(e) =>
                          updateWidgetConfig(selectedWidget.id, {
                            decimals: e.target.value === "" ? undefined : Number(e.target.value),
                          })
                        }
                        placeholder="Auto"
                        className="input"
                        style={{ fontSize: 11, padding: "5px 8px" }}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Prefix</span>
                      <input
                        type="text"
                        value={selectedWidget.config.prefix || ""}
                        onChange={(e) => updateWidgetConfig(selectedWidget.id, { prefix: e.target.value })}
                        placeholder="mis. IDR "
                        className="input"
                        style={{ fontSize: 11, padding: "5px 8px" }}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-[#6E685C]">Suffix</span>
                      <input
                        type="text"
                        value={selectedWidget.config.suffix || ""}
                        onChange={(e) => updateWidgetConfig(selectedWidget.id, { suffix: e.target.value })}
                        placeholder="mis. unit"
                        className="input"
                        style={{ fontSize: 11, padding: "5px 8px" }}
                      />
                    </label>
                  </div>

                  {/* Time-Series Granularity (Paket 5) */}
                  {(selectedWidget.type === "LINE" || selectedWidget.type === "AREA" || selectedWidget.type === "BAR" || selectedWidget.type === "COMBO") && (
                    <label className="flex flex-col gap-1 mb-2">
                      <span className="text-[10px] text-[#6E685C]">Time Granularity (DATE_TRUNC)</span>
                      <div className="select-wrap">
                        <select
                          value={selectedWidget.config.dateGranularity || "raw"}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { dateGranularity: e.target.value })}
                          style={{ fontSize: 11, padding: "5px 8px" }}
                        >
                          <option value="raw">Asli (Tanpa Bucketing)</option>
                          <option value="minute">Per Menit (YYYY-MM-DD HH:MM)</option>
                          <option value="hour">Per Jam (YYYY-MM-DD HH:00)</option>
                          <option value="day">Harian (YYYY-MM-DD)</option>
                          <option value="week">Mingguan (ISO Week)</option>
                          <option value="month">Bulanan (YYYY-MM)</option>
                          <option value="quarter">Kuartalan (YYYY-Q)</option>
                          <option value="year">Tahunan (YYYY)</option>
                        </select>
                      </div>
                    </label>
                  )}

                  {/* KPI / Gauge Target Value */}
                  {(selectedWidget.type === "KPI" || selectedWidget.type === "GAUGE") && (
                    <label className="flex flex-col gap-1 mb-2">
                      <span className="text-[10px] text-[#6E685C]">Target / Goal Value</span>
                      <input
                        type="number"
                        value={selectedWidget.config.targetValue ?? ""}
                        onChange={(e) =>
                          updateWidgetConfig(selectedWidget.id, {
                            targetValue: e.target.value === "" ? undefined : Number(e.target.value),
                          })
                        }
                        placeholder="mis. 100000000"
                        className="input"
                        style={{ fontSize: 11, padding: "5px 8px" }}
                      />
                    </label>
                  )}

                  {/* Bar Orientation & Stacked toggles */}
                  {selectedWidget.type === "BAR" && (
                    <div className="flex items-center gap-3 pt-1">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#57534A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedWidget.config.orientation === "horizontal"}
                          onChange={(e) =>
                            updateWidgetConfig(selectedWidget.id, {
                              orientation: e.target.checked ? "horizontal" : "vertical",
                            })
                          }
                          style={{ accentColor: "#0D5C46" }}
                        />
                        <span>Horizontal</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#57534A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedWidget.config.stacked)}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { stacked: e.target.checked })}
                          style={{ accentColor: "#0D5C46" }}
                        />
                        <span>Stacked</span>
                      </label>
                    </div>
                  )}

                  {selectedWidget.type === "PIE" && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#57534A] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={selectedWidget.config.donut !== false}
                        onChange={(e) => updateWidgetConfig(selectedWidget.id, { donut: e.target.checked })}
                        style={{ accentColor: "#0D5C46" }}
                      />
                      <span>Donut dengan Total Tengah</span>
                    </label>
                  )}
                </div>
              )}

              {/* Color picker */}
              <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  <Palette style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} /> Color
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="color" value={selectedWidget.config.color} onChange={(e) => updateWidgetConfig(selectedWidget.id, { color: e.target.value })} style={{ width: 28, height: 28, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-default)", cursor: "pointer", padding: 0, background: "transparent" }} />
                  <input type="text" value={selectedWidget.config.color} onChange={(e) => updateWidgetConfig(selectedWidget.id, { color: e.target.value })} className="input" style={{ flex: 1, fontSize: 11, padding: "7px 10px", fontFamily: "monospace" }} />
                </div>
              </label>
              {/* Resize presets */}
              <div style={{ marginBottom: 10 }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
                  <Maximize2 style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} /> Size
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                  {[{ w: 3, h: 2, label: "S" }, { w: 4, h: 3, label: "M" }, { w: 6, h: 4, label: "L" }, { w: 12, h: 4, label: "Wide" }].map(sz => (
                    <button key={sz.label} onClick={() => resizeWidget(selectedWidget.id, sz.w, sz.h)}
                      className="btn btn-ghost"
                      style={{
                        padding: "4px 6px", fontSize: 10, justifyContent: "center",
                        ...(selectedWidget.gridW === sz.w && selectedWidget.gridH === sz.h 
                          ? { borderColor: "#0D5C46", color: "#0D5C46", background: "#E6F2EE" } 
                          : {})
                    }}>{sz.label} {sz.w}×{sz.h}</button>
                  ))}</div>
              </div>
              {/* Duplicate & Delete */}
              <button
                type="button"
                onClick={() => duplicateWidget(selectedWidget.id)}
                className="btn btn-secondary w-full justify-center text-xs mb-2"
              >
                <Copy style={{ width: 13, height: 13 }} /> Duplicate Widget
              </button>
              <button
                type="button"
                onClick={() => { removeWidget(selectedWidget.id); }}
                className="btn btn-danger"
                style={{ width: "100%", justifyContent: "center", fontSize: 12 }}
              >
                <Trash2 style={{ width: 13, height: 13 }} /> Remove Widget
              </button>
            </div>
          </aside>
        )}
      </div>

      <AiGenerateModal
        open={aiModalOpen}
        tables={tables}
        onClose={() => setAiModalOpen(false)}
        onGenerated={({ name: genName, widgets: genWidgets, source, repaired, warnings, understood }) => {
          if (genName && !name.trim()) setName(genName);
          const mapped: Widget[] = genWidgets.map((w: any, i: number) => ({
            id: generateWidgetId(),
            type: (w.type || "BAR") as WidgetType,
            title: w.title || `Widget ${i + 1}`,
            gridX: typeof w.gridX === "number" ? w.gridX : (i * 4) % 12,
            gridY: typeof w.gridY === "number" ? w.gridY : Math.floor(i / 3) * 3,
            gridW: typeof w.gridW === "number" ? w.gridW : 4,
            gridH: typeof w.gridH === "number" ? w.gridH : 3,
            config: { ...DEFAULT_CONFIG, ...(w.config || {}) },
          }));
          setWidgets(mapped);
          setShowTemplates(false);
          if (mapped[0]) setSelectedWidgetId(mapped[0].id);

          const modeLabel =
            source === "llm"
              ? "LLM"
              : source === "heuristic_fallback"
              ? "Fallback Offline"
              : "Generator Offline";
          const parts = [`Dashboard dibuat (${modeLabel})`];
          if (understood) parts.push(`Dipahami: ${understood}`);
          if (repaired && repaired > 0) parts.push(`${repaired} widget diperbaiki otomatis`);
          setAiNotice({
            text: parts.join(" · "),
            tone: (warnings && warnings.length > 0) || source === "heuristic_fallback" ? "warn" : "ok",
          });
        }}
      />

      <SaveTemplateModal
        open={saveTemplateOpen}
        widgets={widgets}
        defaultName={name}
        onClose={() => setSaveTemplateOpen(false)}
        onSaved={(tmpl) => {
          setSavedTemplates((prev) => [tmpl, ...prev]);
          setAiNotice({
            text: `Template "${tmpl.name}" tersimpan${tmpl.isShared ? " dan dibagikan ke tenant ini" : ""}.`,
            tone: "ok",
          });
        }}
      />

      <AiRecommendPanel
        open={aiRecommendOpen}
        tables={tables}
        defaultSource={selectedWidget?.config.dataSource || undefined}
        onClose={() => setAiRecommendOpen(false)}
        onAddWidget={(w) => {
          const maxY = widgets.reduce((m, item) => Math.max(m, item.gridY + item.gridH), 0);
          const newW: Widget = {
            id: generateWidgetId(),
            type: (w.type || "LINE") as WidgetType,
            title: w.title || "AI Recommended Widget",
            gridX: 0,
            gridY: maxY,
            gridW: w.gridW || 6,
            gridH: w.gridH || 4,
            config: { ...DEFAULT_CONFIG, ...(w.config || {}) },
          };
          setWidgets((prev) => [...prev, newW]);
          setShowTemplates(false);
          setSelectedWidgetId(newW.id);
        }}
        onAddAll={(recWidgets) => {
          const mapped: Widget[] = recWidgets.map((w, i) => ({
            id: generateWidgetId(),
            type: (w.type || "LINE") as WidgetType,
            title: w.title || `Widget ${i + 1}`,
            gridX: typeof w.gridX === "number" ? w.gridX : (i * 6) % 12,
            gridY: typeof w.gridY === "number" ? w.gridY : Math.floor(i / 2) * 4,
            gridW: typeof w.gridW === "number" ? w.gridW : 6,
            gridH: typeof w.gridH === "number" ? w.gridH : 4,
            config: { ...DEFAULT_CONFIG, ...(w.config || {}) },
          }));
          setWidgets((prev) => [...prev, ...mapped]);
          setShowTemplates(false);
          if (mapped[0]) setSelectedWidgetId(mapped[0].id);
        }}
      />
    </div>
  );
}
