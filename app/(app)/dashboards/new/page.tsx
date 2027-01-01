"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { LineChart, BarChart3, PieChart, AreaChart, Gauge, Table2, Type, Trash2, Copy, Save, Eye, Grid3X3, AlignJustify, Palette, Undo2, Redo2, Sparkles, BookmarkPlus, BarChartHorizontal, ScatterChart, ChartNoAxesColumn, LayoutDashboard, ChartCandlestick } from "lucide-react";
import { Responsive, useContainerWidth } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { authFetch, getStoredAuth } from "@/lib/auth-client";
import { useDraft } from "@/hooks/useDraft";
import DraftBanner from "@/components/DraftBanner";
import WidgetConfigPanel from "./_components/WidgetConfigPanel";
import TemplateGallery, { type SavedTemplate } from "./_components/TemplateGallery";
import { WidgetConfig, Widget, TableOption, ColumnInfo, TemplateOption, WIDGET_TYPE_LABELS, PALETTE_ITEMS, DEFAULT_CONFIG, generateWidgetId, newWidget, WidgetPreviewState, buildPreviewSignature, resolveInitialTableKey } from "./_components/constants";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { GAUNG_CHART_COLORS } from "@/components/charts";
import { WidgetRenderer, type WidgetType } from "@/components/dashboard/WidgetRenderer";
import { useUndoRedo } from "@/components/dashboard/builder/useUndoRedo";
import { AiGenerateModal } from "@/components/dashboard/builder/AiGenerateModal";
import { AiRecommendPanel } from "@/components/dashboard/builder/AiRecommendPanel";
import { SaveTemplateModal } from "@/components/dashboard/builder/SaveTemplateModal";
import { BUILTIN_PRESETS, type DashboardPresetSpec, type PresetWidgetTemplate, type TemplateCategory } from "@/lib/dashboard-presets";
import type { GeneratedWidgetSpec } from "@/lib/ai-dashboard-generator";
import { isContinuousSensorMetric } from "@/lib/ai-dashboard-generator";
import { isDateColumn, isNumericColumn } from "@/lib/ai-column-match";
import { packDashboardRows, packWidgetIntoGrid } from "@/lib/dashboard-layout";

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
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplate[]>([]);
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
        if (Array.isArray(data)) {
          setTables(
            data.map((t) => ({
              ...t,
              layer: String(t.layer || "").toLowerCase(),
            }))
          );
        }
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
      if (!res.ok) throw new Error("Gagal memuat skema");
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
      if (!res.ok) throw new Error("Gagal memuat skema");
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

  // Pre-select Lakehouse table when opened from /lakehouse (?dataSource=layer/table or ?layer=...&table=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const initialKey = resolveInitialTableKey(window.location.search);
    if (!initialKey) return;
    setSelectedTableKey(initialKey);
    setShowTemplates(true);
    fetchTableSchema(initialKey);
  }, [fetchTableSchema]);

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
      if (!res.ok) throw new Error("Gagal memuat data");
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
    const col = { name, type: pgType || "TEXT" };
    if (isDateColumn(col)) return "date";
    if (isNumericColumn(col)) return "numeric";
    return "categorical";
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
            config: { ...DEFAULT_CONFIG, dataSource, xField: dateCols[0].name, dateGranularity: "auto", yField: numCols[0].name, aggregation: agg, color: GAUNG_CHART_COLORS[4] },
          });
        }
      } else if (template.layout === "table") {
        // Row count KPI
        widgets.push({
          id: generateWidgetId(),
          type: "KPI",
          title: "Total Baris",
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
                merged.dataSource = `${String(parsed.layer).toLowerCase()}/${parsed.table}`;
              } else if (merged.dataSource && merged.dataSource.includes("/")) {
                const [l, ...rest] = merged.dataSource.split("/");
                merged.dataSource = `${l.toLowerCase()}/${rest.join("/")}`;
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

  /* ── Apply an industry preset or saved template ── */
  const applyTemplateWidgets = (templateWidgets: GeneratedWidgetSpec[], suggestedName: string) => {
    const mapped: Widget[] = templateWidgets.map((w) => ({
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
    if (!name.trim()) setName(suggestedName);
  };

  /* ── Draft autosave (new dashboards only) ── */
  const [draftKey] = useState(() => {
    if (typeof window === "undefined" || new URLSearchParams(window.location.search).has("edit")) return null;
    const userId = getStoredAuth()?.session.userId ?? getStoredAuth()?.session.id;
    return userId ? `gaung_draft_dashboard_${userId}` : null;
  });
  const draft = useDraft({
    key: draftKey,
    value: { name, widgets },
    dirty: widgets.length > 0 || name.trim() !== "",
  });
  const restoreDraft = () => {
    const d = draft.restore();
    if (!d) return;
    previewKeyRef.current = {};
    setPreviewData({});
    setName(d.name);
    // JSON turns the "place at the bottom" marker (Infinity) into null.
    setWidgets(d.widgets.map((w) => ({ ...w, gridY: w.gridY ?? Infinity })));
    setWidgetCounter(d.widgets.length);
    if (d.widgets.length > 0) setShowTemplates(false);
  };

  /* ── Save ── */
  const handleSave = async () => {
    if (!name.trim()) {
      setSaveMessage("Isi nama dashboard terlebih dahulu");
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
          throw new Error(err.error || "Gagal memperbarui dashboard");
        }
        setSaveMessage("✅ Dashboard diperbarui!");
      } else {
        const createRes = await authFetch("/api/dashboards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        });
        if (!createRes.ok) {
          const err = await createRes.json();
          throw new Error(err.error || "Gagal membuat dashboard");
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
          throw new Error(err.error || "Gagal menyimpan widget");
        }
        setSaveMessage("✅ Dashboard tersimpan!");
      }
      setSavedId(id);
      // A second click must update this dashboard, not create another one.
      setEditingId(id);
      draft.clear();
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
    <div className="min-h-screen bg-(--bg-root) flex flex-col">
      {/* ── Studio Top Toolbar ── */}
      <StudioHeaderBar
        backHref="/dashboards"
        backLabel="Dashboard"
        title="Penyusun Dashboard"
        badges={
          editingId ? (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-(--emerald-tint) text-(--emerald-700) border border-(--emerald-border)">
              Mengubah #{editingId}
            </span>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="inline-flex items-center rounded-lg border border-(--border-default) bg-white overflow-hidden">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                title="Urungkan (Ctrl+Z)"
                aria-label="Urungkan"
                className="p-2 text-(--text-secondary) hover:bg-(--bg-root) hover:text-(--text-primary) disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-0 bg-transparent"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                title="Ulangi (Ctrl+Y)"
                aria-label="Ulangi"
                className="p-2 text-(--text-secondary) hover:bg-(--bg-root) hover:text-(--text-primary) disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-0 border-l border-(--border-subtle) bg-transparent"
              >
                <Redo2 size={15} />
              </button>
            </div>
            <input aria-label="Nama dashboard"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setIsDirty(true);
              }}
              placeholder="Nama dashboard…"
              className="input bg-white border-(--border-default) text-(--text-primary) text-sm"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-(--emerald-700) hover:bg-(--emerald-600) disabled:opacity-60 text-white text-sm font-medium shadow-xs transition-colors cursor-pointer"
            >
              <Save style={{ width: 15, height: 15 }} />
              {saving ? "Menyimpan…" : editingId ? "Perbarui" : "Simpan"}
            </button>
            {savedId && (
              <a href={"/dashboards/" + savedId} className="btn btn-secondary">
                <Eye style={{ width: 14, height: 14 }} />
                Lihat
              </a>
            )}
          </div>
        }
      />

      {saveMessage && (
        <div
          className={`mx-6 mt-4 px-4 py-2.5 rounded-lg text-xs font-medium border ${
            saveMessage.includes("✅")
              ? "bg-(--emerald-tint) border-(--emerald-border) text-(--emerald-700)"
              : "bg-(--danger-tint) border-(--danger-border) text-(--danger-700)"
          }`}
        >
          {saveMessage.replace("✅ ", "").replace("❌ ", "")}
        </div>
      )}
      {aiNotice && (
        <div
          className={`mx-6 mt-3 px-4 py-2.5 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            aiNotice.tone === "ok"
              ? "bg-(--emerald-tint) border-(--emerald-border) text-(--emerald-700)"
              : "bg-(--gold-tint) border-(--gold-border) text-(--gold-700)"
          }`}
        >
          <span>{aiNotice.text}</span>
          <button
            type="button"
            onClick={() => setAiNotice(null)}
            className="text-xs underline bg-transparent border-0 cursor-pointer text-inherit"
          >
            Tutup
          </button>
        </div>
      )}

      {draft.pending && (
        <DraftBanner savedAt={draft.pending.savedAt} onRestore={restoreDraft} onDiscard={draft.discard} />
      )}

      <div className="flex flex-col md:flex-row flex-1 min-h-0">
        {/* ── Left Sidebar: Widget Palette (#FAF8F5) ── */}
        <aside className="w-full md:w-48 shrink-0 bg-(--bg-root) border-b md:border-b-0 md:border-r border-(--border-subtle) p-4">
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 mb-2 rounded-lg text-xs font-semibold text-(--emerald-700) bg-(--emerald-tint) border border-(--emerald-border) hover:bg-[#d5ebe3] transition-all cursor-pointer"
          >
            <Sparkles size={14} />
            <span>Buat dengan AI</span>
          </button>
          <button
            type="button"
            onClick={() => setAiRecommendOpen(true)}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 mb-4 rounded-lg text-xs font-semibold text-(--gold-700) bg-(--gold-tint) border border-(--gold-border) hover:bg-[#f6e8c3] transition-all cursor-pointer"
          >
            <Sparkles size={14} />
            <span>Saran Visual AI</span>
          </button>
          <h2 className="text-xs uppercase tracking-widest text-(--text-muted) font-semibold mb-3">
            Daftar Widget
          </h2>
          <div className="flex md:flex-col gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {PALETTE_ITEMS.map((item) => (
              <button
                key={item.type}
                onClick={() => addWidget(item.type)}
                className="flex items-center gap-2.5 shrink-0 md:w-full px-3 py-2 rounded-lg text-xs font-medium text-(--text-secondary) bg-white border border-(--border-subtle) hover:border-(--emerald-700) hover:text-(--emerald-700) transition-all cursor-pointer"
              >
                <span className="text-(--emerald-700)">
                  {item.icon === "LineChart" ? <LineChart style={{ width: 15, height: 15 }} /> : 
                   item.icon === "BarChart3" ? <BarChart3 style={{ width: 15, height: 15 }} /> :
                   item.icon === "PieChart" ? <PieChart style={{ width: 15, height: 15 }} /> :
                   item.icon === "AreaChart" ? <AreaChart style={{ width: 15, height: 15 }} /> :
                   item.icon === "Gauge" ? <Gauge style={{ width: 15, height: 15 }} /> :
                   item.icon === "BarChartHorizontal" ? <BarChartHorizontal style={{ width: 15, height: 15 }} /> :
                   item.icon === "Grid3X3" ? <Grid3X3 style={{ width: 15, height: 15 }} /> :
                   item.icon === "ScatterChart" ? <ScatterChart style={{ width: 15, height: 15 }} /> :
                   item.icon === "Waterfall" ? <ChartNoAxesColumn style={{ width: 15, height: 15 }} /> :
                   item.icon === "Treemap" ? <LayoutDashboard style={{ width: 15, height: 15 }} /> :
                   item.icon === "Boxplot" ? <ChartCandlestick style={{ width: 15, height: 15 }} /> :
                   item.icon === "Table2" ? <Table2 style={{ width: 15, height: 15 }} /> :
                   <Type style={{ width: 15, height: 15 }} />}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          {widgets.length > 1 && (
            <div className="mt-5 pt-4 border-t border-(--border-subtle)">
              <h2 className="text-xs uppercase tracking-widest text-(--text-muted) font-semibold mb-2">
                Atur
              </h2>
              <div className="flex gap-1.5">
                <button
                  onClick={autoArrange}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white border border-(--border-subtle) text-(--text-secondary) hover:border-(--emerald-700) hover:text-(--emerald-700) cursor-pointer"
                >
                  <Grid3X3 style={{ width: 12, height: 12 }} /> Grid
                </button>
                <button
                  onClick={stackVertical}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white border border-(--border-subtle) text-(--text-secondary) hover:border-(--emerald-700) hover:text-(--emerald-700) cursor-pointer"
                >
                  <AlignJustify style={{ width: 12, height: 12 }} /> Tumpuk
                </button>
              </div>
              <p className="text-xs text-(--text-muted) mt-2 text-center">{widgets.length} widget</p>
            </div>
          )}
        </aside>

        {/* ── Center Workspace: Dotted Light Studio Canvas ── */}
        <div ref={containerRef} className="flex-1 min-w-0 studio-canvas p-3 md:p-6 overflow-auto">
          {showTemplates && (
            <TemplateGallery
              selectedTableKey={selectedTableKey}
              onSelectTable={(key) => {
                setSelectedTableKey(key);
                if (key) fetchTableSchema(key);
              }}
              tables={tables}
              loadingColumns={loadingColumns}
              tableColumns={tableColumns}
              onGenerate={(template) => generateWidgets(selectedTableKey, tableColumns, template)}
              templateFilter={templateFilter}
              setTemplateFilter={setTemplateFilter}
              presets={presets}
              savedTemplates={savedTemplates}
              setSavedTemplates={setSavedTemplates}
              onApply={applyTemplateWidgets}
            />
          )}
          {!showTemplates && (
            <div style={{ minHeight: 460 }}>
              {widgets.length === 0 ? (
                <div className="empty-state bg-white/80 rounded-xl border border-dashed border-(--border-default) p-12">
                  <h3 className="text-(--text-primary)">Tambahkan widget</h3>
                  <p className="text-(--text-muted) text-xs">Pilih widget dari daftar atau kembali ke template</p>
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
                          ? "border-2 border-(--emerald-700) ring-2 ring-(--emerald-tint) shadow-md"
                          : "border border-(--border-subtle) hover:border-(--border-default) shadow-xs"
                      }`}
                    >
                      <div
                        className="drag-handle flex items-center justify-between px-3 py-2 border-b border-(--border-subtle) bg-(--bg-root) cursor-grab"
                      >
                        <span className="text-xs font-medium text-(--text-primary) truncate">{w.title}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-(--bg-sidebar) text-(--text-secondary) border border-(--border-subtle)">
                            {WIDGET_TYPE_LABELS[w.type]}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); duplicateWidget(w.id); }}
                            title="Duplikat widget"
                            aria-label="Duplikat widget"
                            className="text-(--text-muted) hover:text-(--emerald-700) bg-transparent border-0 cursor-pointer p-0"
                          >
                            <Copy style={{ width: 12, height: 12 }} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removeWidget(w.id); }}
                            title="Hapus widget"
                            aria-label="Hapus widget"
                            className="text-(--text-muted) hover:text-(--danger-700) bg-transparent border-0 cursor-pointer p-0"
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
          <WidgetConfigPanel
            selectedWidget={selectedWidget}
            updateWidget={updateWidget}
            updateWidgetConfig={updateWidgetConfig}
            tables={tables}
            widgetColumns={widgetColumns}
            distinctValues={distinctValues}
            loadingDistinctValues={loadingDistinctValues}
            resizeWidget={resizeWidget}
            duplicateWidget={duplicateWidget}
            removeWidget={removeWidget}
          />
        )}
      </div>

      <AiGenerateModal
        open={aiModalOpen}
        tables={tables}
        onClose={() => setAiModalOpen(false)}
        onGenerated={({ name: genName, widgets: genWidgets, source, aiNotice: engineNotice, repaired, warnings, understood }) => {
          if (genName && !name.trim()) setName(genName);
          const rawMapped: Widget[] = genWidgets.map((w: any, i: number) => {
            const rawCfg = { ...DEFAULT_CONFIG, ...(w.config || {}) };
            if (rawCfg.dataSource && rawCfg.dataSource.includes("/")) {
              const [l, ...rest] = String(rawCfg.dataSource).split("/");
              rawCfg.dataSource = `${l.toLowerCase()}/${rest.join("/")}`;
            }
            return {
              id: generateWidgetId(),
              type: (w.type || "BAR") as WidgetType,
              title: w.title || `Widget ${i + 1}`,
              gridX: typeof w.gridX === "number" ? w.gridX : (i * 4) % 12,
              gridY: typeof w.gridY === "number" ? w.gridY : Math.floor(i / 3) * 3,
              gridW: typeof w.gridW === "number" ? w.gridW : 4,
              gridH: typeof w.gridH === "number" ? w.gridH : 3,
              config: rawCfg,
            };
          });
          const packed = packDashboardRows(rawMapped);
          previewKeyRef.current = {};
          setPreviewData({});
          setWidgets(packed);
          setShowTemplates(false);
          if (packed[0]) setSelectedWidgetId(packed[0].id);

          const modeLabel =
            source === "llm"
              ? "AI LLM"
              : source === "heuristic_fallback"
              ? "Fallback Offline"
              : "Smart Engine";
          const parts = [`Dashboard dibuat (${modeLabel})`];
          if (engineNotice) parts.push(engineNotice);
          if (understood) parts.push(`Dipahami: ${understood}`);
          if (repaired && repaired > 0) parts.push(`${repaired} widget disesuaikan`);
          setAiNotice({
            text: parts.join(" · "),
            tone: engineNotice || (warnings && warnings.length > 0) || source === "heuristic_fallback" ? "warn" : "ok",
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
        defaultSource={selectedWidget?.config.dataSource || selectedTableKey || undefined}
        onClose={() => setAiRecommendOpen(false)}
        onAddWidget={(w) => {
          const rawCfg = { ...DEFAULT_CONFIG, ...(w.config || {}) };
          if (rawCfg.dataSource && rawCfg.dataSource.includes("/")) {
            const [l, ...rest] = String(rawCfg.dataSource).split("/");
            rawCfg.dataSource = `${l.toLowerCase()}/${rest.join("/")}`;
          }
          const defaultW = w.type === "KPI" ? 3 : w.type === "TABLE" ? 12 : w.gridW || 6;
          const defaultH = w.type === "KPI" ? 2 : w.gridH || 4;
          const newId = generateWidgetId();
          setWidgets((prev) => {
            const placed = packWidgetIntoGrid(prev, {
              id: newId,
              type: (w.type || "LINE") as WidgetType,
              title: w.title || "Widget Rekomendasi AI",
              gridX: 0,
              gridY: 0,
              gridW: defaultW,
              gridH: defaultH,
              config: rawCfg,
            });
            return [...prev, placed];
          });
          setShowTemplates(false);
          setSelectedWidgetId(newId);
        }}
        onAddAll={(recWidgets) => {
          const mapped: Widget[] = recWidgets.map((w, i) => {
            const rawCfg = { ...DEFAULT_CONFIG, ...(w.config || {}) };
            if (rawCfg.dataSource && rawCfg.dataSource.includes("/")) {
              const [l, ...rest] = String(rawCfg.dataSource).split("/");
              rawCfg.dataSource = `${l.toLowerCase()}/${rest.join("/")}`;
            }
            return {
              id: generateWidgetId(),
              type: (w.type || "LINE") as WidgetType,
              title: w.title || `Widget ${i + 1}`,
              gridX: 0,
              gridY: 0,
              gridW: w.type === "KPI" ? 3 : w.type === "TABLE" ? 12 : w.gridW || 6,
              gridH: w.type === "KPI" ? 2 : w.gridH || 4,
              config: rawCfg,
            };
          });
          setWidgets((prev) => {
            if (prev.length === 0) {
              return packDashboardRows(mapped);
            }
            const next = [...prev];
            for (const item of mapped) {
              next.push(packWidgetIntoGrid(next, item));
            }
            return next;
          });
          setShowTemplates(false);
          if (mapped[0]) setSelectedWidgetId(mapped[0].id);
        }}
      />
    </div>
  );
}
