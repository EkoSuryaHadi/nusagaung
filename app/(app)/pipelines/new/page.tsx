"use client";

import {
  useState,
  useRef,
  useCallback,
  useEffect,
  Suspense,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { v4 as randomId } from "uuid";
import { authFetch, getStoredAuth } from "@/lib/auth-client";
import { useDraft } from "@/hooks/useDraft";
import DraftBanner from "@/components/DraftBanner";
import { StepIcon, GoalIcon, TemplateIcon } from "@/components/StepIcon";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { StudioStepCard, type MedallionTier } from "@/components/pipeline/StudioStepCard";
import {
  Compass,
  Save,
  Play,
  Loader2,
  Settings,
  Wrench,
  PenTool,
  LayoutGrid,
  Database,
  FileText,
  Layers,
} from "lucide-react";
import {
  STEP_TYPES,
  StepType,
  PipelineNode,
  ConfigState,
  SimpleGoalId,
  SIMPLE_GOALS,
  SimpleSource,
  TEMPLATES,
  defaultConfig,
} from "./_components/constants";
import { Styles } from "./_components/ui";
import { ConfigPanel } from "./_components/ConfigPanel";

// ──────────────────────────────────────────────
// MAIN PAGE
// ──────────────────────────────────────────────

function NewPipelineContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Pre-fill from query params (e.g. from source card "Create Pipeline" button)
  const prefilledSourceId = searchParams.get("sourceId") || "";
  const prefilledSourceName = searchParams.get("sourceName") || "";
  // Pre-fill from lakehouse detail page
  const prefilledSourceTable = searchParams.get("sourceTable") || "";
  const prefilledSourceLayer = (searchParams.get("sourceLayer") || "").toUpperCase(); // BRONZE | SILVER | GOLD
  const prefilledTargetLayer = searchParams.get("targetLayer")?.toUpperCase() || "";

  const displaySource = prefilledSourceName || prefilledSourceTable;
  const hasLakehouseSource = !!(prefilledSourceTable && prefilledSourceLayer);

  const [name, setName] = useState(displaySource ? `${displaySource} Pipeline` : "");
  const [description, setDescription] = useState("");
  const [sourceId, setSourceId] = useState(prefilledSourceId);
  const [nodes, setNodes] = useState<PipelineNode[]>(() => {
    // Auto-add SOURCE and OUTPUT nodes when coming from a data source card
    if (prefilledSourceId) {
      const sourceNode: PipelineNode = {
        id: randomId(),
        type: "SOURCE",
        order: 1,
        config: { sourceId: prefilledSourceId },
      };
      let tblName = prefilledSourceName.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_clean";
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;
      const outputNode: PipelineNode = {
        id: randomId(),
        type: "OUTPUT",
        order: 2,
        config: { outputLayer: "SILVER", outputTable: tblName },
      };
      return [sourceNode, outputNode];
    }
    return [];
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showTemplates, setShowTemplates] = useState(true);

  // ── Simple Mode State ──
  const [mode, setMode] = useState<"simple" | "advanced">("simple");
  const [simpleStep, setSimpleStep] = useState<1 | 2 | 3>(1);
  const [selectedGoal, setSelectedGoal] = useState<SimpleGoalId | null>(null);
  const [selectedSource, setSelectedSource] = useState<SimpleSource | null>(null);
  const [sources, setSources] = useState<any[]>([]);
  const [lakehouseTables, setLakehouseTables] = useState<any[]>([]);
  const [simpleRunning, setSimpleRunning] = useState(false);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);

  // ── Draft: survives reload, tab close and navigating away ──
  const [draftKey] = useState(() => {
    const userId = getStoredAuth()?.session.userId ?? getStoredAuth()?.session.id;
    return userId ? `gaung_draft_pipeline_${userId}` : null;
  });
  // What the page started with, including anything pre-filled from the URL.
  const [initial] = useState(() => ({ name, sourceId, nodes: JSON.stringify(nodes) }));
  const dirty =
    selectedGoal !== null ||
    description !== "" ||
    name !== initial.name ||
    sourceId !== initial.sourceId ||
    JSON.stringify(nodes) !== initial.nodes ||
    (selectedSource !== null && !prefilledSourceId && !hasLakehouseSource);
  const draft = useDraft({
    key: draftKey,
    dirty,
    value: { name, description, sourceId, nodes, mode, simpleStep, selectedGoal, selectedSource, showTemplates },
  });

  const restoreDraft = () => {
    const d = draft.restore();
    if (!d) return;
    setName(d.name);
    setDescription(d.description);
    setSourceId(d.sourceId);
    setNodes(d.nodes);
    setMode(d.mode);
    setSimpleStep(d.simpleStep);
    setSelectedGoal(d.selectedGoal);
    setSelectedSource(d.selectedSource);
    setShowTemplates(d.showTemplates);
    setSelectedId(null);
  };
  const clearDraft = draft.clear;

  // Auto-fill source from query params when in simple mode
  const simpleSourceName = selectedSource?.name || "";
  const simplePipelineName = simpleSourceName && selectedGoal
    ? `${simpleSourceName} - ${SIMPLE_GOALS.find(g => g.id === selectedGoal)?.title || ""}`
    : simpleSourceName
      ? `${simpleSourceName} Pipeline`
      : "";

  // Fetch sources & lakehouse tables unconditionally
  useEffect(() => {
    async function fetchData() {
      try {
        const [srcRes, lhRes] = await Promise.all([
          authFetch("/api/sources"),
          authFetch("/api/lakehouse/tables"),
        ]);
        if (srcRes.ok) {
          const srcData = await srcRes.json();
          if (Array.isArray(srcData)) setSources(srcData);
        }
        if (lhRes.ok) {
          const lhData = await lhRes.json();
          if (Array.isArray(lhData)) setLakehouseTables(lhData);
        }
      } catch {}
    }
    fetchData();
  }, []);

  // Auto-fetch columns for availableColumns
  useEffect(() => {
    const sourceNode = nodes.find((n) => n.type === "SOURCE");
    const srcId = sourceNode?.config?.sourceId || sourceId;
    const srcTable = (sourceNode?.config as any)?.sourceTable || prefilledSourceTable;

    if (srcId) {
      authFetch(`/api/sources/${srcId}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.preview?.columns && Array.isArray(data.preview.columns)) {
            setAvailableColumns(data.preview.columns);
          }
        })
        .catch(() => {});
    } else if (srcTable) {
      const tbl = lakehouseTables.find(
        (t) => t.tableName?.toLowerCase() === srcTable?.toLowerCase()
      );
      if (tbl?.schema) {
        try {
          const parsed = typeof tbl.schema === "string" ? JSON.parse(tbl.schema) : tbl.schema;
          if (Array.isArray(parsed)) {
            setAvailableColumns(parsed.map((c: any) => (typeof c === "string" ? c : c.name)));
          }
        } catch {}
      }
    }
  }, [nodes, sourceId, prefilledSourceTable, lakehouseTables]);

  // Auto-select source from query params in simple mode
  useEffect(() => {
    if (mode !== "simple") return;
    if (selectedSource) return; // already selected
    if (prefilledSourceId && prefilledSourceName) {
      setSelectedSource({
        type: "datasource",
        id: Number(prefilledSourceId),
        name: prefilledSourceName,
        rows: 0,
        sourceId: Number(prefilledSourceId),
      });
    } else if (hasLakehouseSource) {
      setSelectedSource({
        type: "lakehouse",
        id: prefilledSourceTable,
        name: prefilledSourceTable,
        rows: 0,
        layer: prefilledSourceLayer,
        tableName: prefilledSourceTable,
      });
    }
  }, [mode, prefilledSourceId, prefilledSourceName, hasLakehouseSource, prefilledSourceTable, prefilledSourceLayer, selectedSource]);

  // Handle simple mode run: POST pipeline → POST run → redirect
  const handleSimpleRun = useCallback(async () => {
    if (!selectedSource || !selectedGoal) return;
    setSimpleRunning(true);
    setError("");

    const goal = SIMPLE_GOALS.find(g => g.id === selectedGoal);
    if (!goal) return;

    try {
      const sourceName = selectedSource.name;
      let tblName = sourceName.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;

      const steps = goal.steps.map((stepType, i) => {
        const baseConfig = { ...defaultConfig[stepType] };
        const goalConfig = goal.autoConfig[stepType] || {};

        if (stepType === "SOURCE") {
          if (selectedSource.type === "datasource") {
            baseConfig.sourceId = String(selectedSource.sourceId ?? selectedSource.id);
          } else {
            (baseConfig as any).sourceTable = selectedSource.tableName || selectedSource.name;
            (baseConfig as any).sourceLayer = selectedSource.layer || "BRONZE";
          }
        }

        if (stepType === "OUTPUT") {
          (baseConfig as any).outputLayer = goal.outputLayer;
          (baseConfig as any).outputTable = tblName;
        }

        return {
          type: stepType,
          order: i + 1,
          config: JSON.stringify({ ...baseConfig, ...goalConfig }),
          inputLayer: stepType === "SOURCE" ? goal.outputLayer : null,
          outputLayer: stepType === "OUTPUT" ? goal.outputLayer : null,
          outputTable: stepType === "OUTPUT" ? tblName : null,
        };
      });

      const body = {
        name: simplePipelineName || `${sourceName} - ${goal.title}`,
        description: null,
        sourceId: selectedSource.type === "datasource" ? Number(selectedSource.sourceId ?? selectedSource.id) : null,
        steps,
      };

      // 1. Create pipeline
      const createRes = await authFetch("/api/pipelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!createRes.ok) {
        const errData = await createRes.json().catch(() => ({}));
        throw new Error(errData.error || "Gagal membuat pipeline");
      }

      const pipeline = await createRes.json();
      clearDraft();

      // 2. Run pipeline
      const runRes = await authFetch(`/api/pipelines/${pipeline.id}/run`, {
        method: "POST",
      });

      if (!runRes.ok) {
        // Pipeline created but run failed — redirect to detail anyway
        router.push(`/pipelines/${pipeline.id}?run=failed`);
        return;
      }

      // 3. Redirect to detail with success
      router.push(`/pipelines/${pipeline.id}?success=true`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Pipeline gagal");
      setSimpleRunning(false);
    }
  }, [selectedSource, selectedGoal, simplePipelineName, router, clearDraft]);

  const canvasRef = useRef<HTMLDivElement>(null);

  const handleTemplateClick = useCallback(
    (tpl: typeof TEMPLATES[number] | null) => {
      setShowTemplates(false);
      if (!tpl) return; // custom — keep current nodes (or empty)

      const srcId = prefilledSourceId || sourceId;
      let tblName = (prefilledSourceTable || prefilledSourceName).toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
      // PostgreSQL doesn't allow table names starting with digits
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;

      const newNodes: PipelineNode[] = tpl.steps.map((step, i) => ({
        id: randomId(),
        type: step.type,
        order: i + 1,
        config: {
          ...defaultConfig[step.type],
          ...(step.type === "SOURCE" && srcId ? { sourceId: srcId } : {}),
          ...(step.type === "SOURCE" && hasLakehouseSource ? { sourceTable: prefilledSourceTable, sourceLayer: prefilledSourceLayer } : {}),
          ...(step.type === "OUTPUT" ? { outputLayer: step.overrides?.outputLayer || "SILVER", outputTable: tblName + (step.overrides?.outputLayer ? "_" + step.overrides.outputLayer.toLowerCase() : "") } : {}),
          ...(step.overrides || {}),
        },
      }));
      setNodes(newNodes);
      setSelectedId(null);
    },
    [prefilledSourceId, prefilledSourceName, prefilledSourceTable, sourceId],
  );

  // ── Add node from toolbox ──
  const addNode = useCallback(
    (type: StepType) => {
      const newNode: PipelineNode = {
        id: randomId(),
        type,
        order: nodes.length + 1,
        config: { ...defaultConfig[type] },
      };
      const updated = [...nodes, newNode];
      setNodes(updated);
      setSelectedId(newNode.id);
    },
    [nodes],
  );

  // ── Move node up/down ──
  const moveNode = useCallback(
    (id: string, direction: "up" | "down") => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id);
        if (idx < 0) return prev;
        const target = direction === "up" ? idx - 1 : idx + 1;
        if (target < 0 || target >= prev.length) return prev;
        const swapped = [...prev];
        [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
        return swapped.map((n, i) => ({ ...n, order: i + 1 }));
      });
    },
    [],
  );

  // ── Update config for selected node ──
  const updateConfig = useCallback(
    (patch: ConfigState) => {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === selectedId ? { ...n, config: { ...n.config, ...patch } } : n,
        ),
      );
    },
    [selectedId],
  );

  // ── Delete node ──
  const deleteNode = useCallback(
    (id: string) => {
      setNodes((prev) => {
        const filtered = prev.filter((n) => n.id !== id);
        return filtered.map((n, i) => ({ ...n, order: i + 1 }));
      });
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId],
  );

  // ── Save pipeline ──
  const handleSave = async () => {
    if (!name.trim()) {
      setError("Nama pipeline wajib diisi");
      return;
    }
    if (nodes.length === 0) {
      setError("Tambahkan minimal satu langkah");
      return;
    }

    // Client-side Gold layer validation
    for (const node of nodes) {
      if (node.type === "OUTPUT" && (node.config as ConfigState).outputLayer === "GOLD") {
        const hasPrecedingTransform = nodes.some(
          (n) => (n.type === "AGGREGATE" || n.type === "JOIN" || n.type === "PIVOT") && n.order < node.order
        );
        if (!hasPrecedingTransform) {
          setError("OUTPUT ke layer GOLD membutuhkan langkah AGGREGATE, JOIN, atau PIVOT sebelumnya. Tambahkan sebelum langkah OUTPUT.");
          setSaving(false);
          return;
        }
      }
    }

    setSaving(true);
    setError("");

    try {
      const steps = nodes.map((n) => ({
        type: n.type,
        order: n.order,
        config: JSON.stringify(n.config),
        inputLayer: n.type === "SOURCE" ? (n.config as ConfigState).outputLayer || "SILVER" : null,
        outputLayer: n.type === "OUTPUT" ? (n.config as ConfigState).outputLayer || "SILVER" : null,
        outputTable: n.type === "OUTPUT" ? (n.config as ConfigState).outputTable || null : null,
      }));

      const body = {
        name: name.trim(),
        description: description.trim() || null,
        sourceId: sourceId ? Number(sourceId) : null,
        steps,
      };

      const res = await authFetch("/api/pipelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan");
      clearDraft();
      router.push(`/pipelines/${data.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  // ── Selected node ──
  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  return (
    <div className="h-screen flex flex-col bg-(--bg-root) text-(--text-primary)">
      <Styles />

      {/* === STUDIO TOP BAR === */}
      <StudioHeaderBar
        onBack={() => router.push("/pipelines")}
        backLabel="Kembali"
        title="Perancang Pipeline"
        centerSlot={
          <div className="inline-flex p-0.5 rounded-lg bg-(--bg-sidebar) border border-(--border-subtle)">
            <button
              type="button"
              onClick={() => { setMode("simple"); setSimpleStep(1); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "simple"
                  ? "bg-(--emerald-700) text-white shadow-xs"
                  : "text-(--text-secondary) hover:text-(--text-primary)"
              }`}
            >
              <Compass size={13} />
              <span>Sederhana</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("advanced")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "advanced"
                  ? "bg-(--emerald-700) text-white shadow-xs"
                  : "text-(--text-secondary) hover:text-(--text-primary)"
              }`}
            >
              <Settings size={13} />
              <span>Lanjutan</span>
            </button>
          </div>
        }
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {error && (
              <span className="text-(--danger-700) bg-(--danger-tint) border border-(--danger-border) px-2.5 py-1 rounded-md text-xs font-medium">
                {error}
              </span>
            )}
            {mode === "advanced" && (
              <>
                <input aria-label="Nama pipeline"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama pipeline..."
                  className="w-48 px-3 py-1.5 rounded-lg bg-white border border-(--border-default) text-(--text-primary) text-sm placeholder:text-(--text-muted) focus:outline-none focus:border-(--emerald-700) transition-colors"
                />
                <input aria-label="ID sumber data"
                  value={sourceId}
                  onChange={(e) => setSourceId(e.target.value)}
                  placeholder="ID Sumber"
                  className="w-28 px-3 py-1.5 rounded-lg bg-white border border-(--border-default) text-(--text-primary) text-sm placeholder:text-(--text-muted) focus:outline-none focus:border-(--emerald-700) transition-colors"
                />
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-(--emerald-700) text-white text-sm font-semibold hover:bg-(--emerald-600) disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Save size={14} />
                  <span>{saving ? "Menyimpan..." : "Simpan Pipeline"}</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {/* === BODY === */}
      {draft.pending && (
        <DraftBanner savedAt={draft.pending.savedAt} onRestore={restoreDraft} onDiscard={draft.discard} />
      )}

      {mode === "simple" ? (
        /* ── SIMPLE MODE: Goal-Based Wizard ── */
        <div className="flex-1 overflow-y-auto flex flex-col items-center py-8 px-6 studio-canvas">
          {/* Step indicator */}
          <div className="flex items-center gap-0 mb-10">
            {[
              { num: 1, label: "Pilih Data" },
              { num: 2, label: "Pilih Tujuan" },
              { num: 3, label: "Tinjau & Jalankan" },
            ].map((s, idx) => (
              <div key={s.num} className="flex items-center gap-0">
                <button
                  onClick={() => s.num < simpleStep ? setSimpleStep(s.num as 1 | 2 | 3) : undefined}
                  className="flex items-center gap-2 group"
                  style={{ cursor: s.num < simpleStep ? "pointer" : "default" }}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                      simpleStep === s.num
                        ? "bg-(--emerald-700) text-white shadow-xs"
                        : simpleStep > s.num
                        ? "bg-(--emerald-tint) text-(--emerald-700) border border-(--emerald-border)"
                        : "bg-white text-(--text-muted) border border-(--border-default)"
                    }`}
                  >
                    {simpleStep > s.num ? "✓" : s.num}
                  </div>
                  <span
                    className={`text-xs transition-colors ${
                      simpleStep === s.num
                        ? "text-(--emerald-700) font-bold"
                        : simpleStep > s.num
                        ? "text-(--text-secondary) font-medium"
                        : "text-(--text-muted)"
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {idx < 2 && (
                  <div
                    className={`w-12 h-0.5 mx-2 transition-colors ${
                      simpleStep > idx + 1 ? "bg-(--emerald-700)" : "bg-(--border-default)"
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          {/* ── Step 1: Pilih Data ── */}
          {simpleStep === 1 && (
            <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
              <div className="text-center space-y-2 mb-6">
                <h2
                  className="text-2xl font-medium text-(--text-primary)"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Pilih Sumber Data
                </h2>
                <p className="text-(--text-secondary) text-sm">
                  Pilih data yang ingin Anda olah. Bisa dari file upload atau tabel lakehouse.
                </p>
              </div>

              {/* Data Sources */}
              {sources.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-(--text-secondary) uppercase tracking-wider flex items-center gap-2">
                    <Database size={15} className="text-(--emerald-700)" />
                    Sumber Data
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {sources.map((src) => (
                      <button
                        key={`src-${src.id}`}
                        onClick={() => {
                          setSelectedSource({
                            type: "datasource",
                            id: src.id,
                            name: src.name,
                            rows: src.rowsCount || 0,
                            sourceId: src.id,
                          });
                          setSimpleStep(2);
                        }}
                        className="text-left p-4 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) hover:shadow-md transition-all group cursor-pointer shadow-xs"
                      >
                        <div className="flex items-start justify-between mb-2">
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-(--emerald-tint) text-(--emerald-700)">
                            <FileText size={16} />
                          </span>
                          <span className="bg-(--bg-sidebar) text-(--text-secondary) border border-(--border-subtle) text-xs font-semibold px-2 py-0.5 rounded-full">
                            CSV
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-(--text-primary) group-hover:text-(--emerald-700) transition-colors">
                          {src.name}
                        </p>
                        <p className="text-xs text-(--text-muted) mt-1">
                          {src.rowsCount != null ? `${Number(src.rowsCount ?? 0).toLocaleString("id-ID")} baris` : ""}
                          {src.columnsCount != null ? ` • ${src.columnsCount} kolom` : ""}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Lakehouse Tables */}
              {lakehouseTables.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-(--text-secondary) uppercase tracking-wider mt-6 flex items-center gap-2">
                    <Layers size={15} className="text-(--emerald-700)" />
                    Tabel Lakehouse
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {lakehouseTables.map((tbl) => {
                      const layer = (tbl.layer || "SILVER").toUpperCase() as MedallionTier;
                      const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;

                      return (
                        <button
                          key={`lh-${tbl.id}`}
                          onClick={() => {
                            setSelectedSource({
                              type: "lakehouse",
                              id: tbl.id,
                              name: tbl.tableName || tbl.displayName,
                              rows: tbl.rowsCount || 0,
                              layer: layer,
                              tableName: tbl.tableName,
                            });
                            setSimpleStep(2);
                          }}
                          className="text-left p-4 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) hover:shadow-md transition-all group cursor-pointer shadow-xs"
                        >
                          <div className="flex items-start justify-between mb-2">
                            <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-(--emerald-tint) text-(--emerald-700)">
                              <Database size={16} />
                            </span>
                            <span
                              className="text-xs font-semibold px-2 py-0.5 rounded-full border"
                              style={{
                                background: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                            >
                              {layer}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-(--text-primary) group-hover:text-(--emerald-700) transition-colors">
                            {tbl.displayName || tbl.tableName}
                          </p>
                          <p className="text-xs text-(--text-muted) mt-1">
                            {tbl.rowsCount != null ? `${Number(tbl.rowsCount ?? 0).toLocaleString("id-ID")} baris` : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {sources.length === 0 && lakehouseTables.length === 0 && (
                <div className="text-center py-12 space-y-3 bg-white rounded-xl border border-(--border-subtle) p-8">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-(--emerald-tint) text-(--emerald-700) mx-auto mb-2">
                    <Database size={24} />
                  </div>
                  <p className="text-(--text-secondary) text-sm font-medium">Belum ada data tersedia.</p>
                  <p className="text-(--text-muted) text-xs">
                    Upload CSV terlebih dahulu di halaman{" "}
                    <span className="text-(--emerald-700) font-semibold">Sumber Data</span>.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: Pilih Tujuan ── */}
          {simpleStep === 2 && (
            <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
              <div className="text-center space-y-2 mb-6">
                <h2
                  className="text-2xl font-medium text-(--text-primary)"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Apa yang Ingin Dilakukan?
                </h2>
                <p className="text-(--text-secondary) text-sm">
                  Pilih tujuan pengolahan data. Pipeline akan otomatis dibuat sesuai pilihan Anda.
                </p>
                {selectedSource && (
                  <p className="text-(--text-muted) text-xs mt-1">
                    📥 Data: <span className="font-semibold text-(--text-primary)">{selectedSource.name}</span>
                    {selectedSource.rows > 0 && (
                      <span className="ml-1">({selectedSource.rows} baris)</span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {SIMPLE_GOALS.map((goal) => (
                  <button
                    key={goal.id}
                    onClick={() => {
                      setSelectedGoal(goal.id);
                      setSimpleStep(3);
                    }}
                    className="text-left p-5 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) hover:shadow-md transition-all group cursor-pointer shadow-xs"
                  >
                    <div className="w-11 h-11 rounded-lg flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) mb-3">
                      <GoalIcon goalId={goal.id} size={22} />
                    </div>
                    <p className="text-sm font-bold text-(--text-primary) group-hover:text-(--emerald-700) transition-colors">
                      {goal.title}
                    </p>
                    <p className="text-xs text-(--text-secondary) mt-1 leading-relaxed">
                      &ldquo;{goal.question}&rdquo;
                    </p>
                    <div className="mt-3 p-2.5 bg-(--bg-root) border border-(--border-subtle) rounded-lg">
                      <p className="text-xs font-medium text-(--text-muted)">
                        {goal.previewLabel}
                      </p>
                      <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                        {goal.steps.map((st, i) => {
                          const si = STEP_TYPES.find((s) => s.type === st);
                          return (
                            <span key={i} className="flex items-center gap-0.5">
                              {i > 0 && <span className="text-(--text-muted) text-xs">→</span>}
                              <span className="inline-flex items-center gap-1 bg-white text-(--text-secondary) text-xs px-1.5 py-0.5 rounded border border-(--border-subtle)">
                                <StepIcon type={st} size={10} className="text-(--emerald-700)" />
                                <span>{si?.label}</span>
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="text-center pt-4">
                <button
                  onClick={() => setSimpleStep(1)}
                  className="text-sm text-(--text-secondary) hover:text-(--text-primary) transition-colors cursor-pointer"
                >
                  ← Kembali pilih data
                </button>
              </div>
            </div>
          )}

          {/* ── Step 3: Tinjau & Jalankan ── */}
          {simpleStep === 3 && selectedSource && selectedGoal && (() => {
            const goal = SIMPLE_GOALS.find(g => g.id === selectedGoal)!;
            const tblName = selectedSource.name.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
            const displayTbl = /^[0-9]/.test(tblName) ? "t_" + tblName : tblName;

            return (
              <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
                <div className="text-center space-y-2 mb-4">
                  <h2
                    className="text-2xl font-medium text-(--text-primary)"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    Tinjau & Jalankan
                  </h2>
                  <p className="text-(--text-secondary) text-sm">
                    Tinjau pipeline yang akan otomatis dibuat. Klik <strong className="text-(--emerald-700)">Jalankan</strong> untuk langsung memproses data.
                  </p>
                </div>

                {/* Pipeline flow preview */}
                <div className="bg-white border border-(--border-subtle) rounded-2xl p-6 shadow-xs space-y-0">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-(--text-muted) mb-4">
                    Ringkasan Pipeline
                  </h3>

                  <div className="flex flex-col items-center gap-0">
                    {goal.steps.map((st, i) => {
                      const si = STEP_TYPES.find(s => s.type === st)!;
                      const isOutput = st === "OUTPUT";
                      const layer = goal.outputLayer as MedallionTier;
                      const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;

                      // Build step description
                      let desc = "";
                      if (st === "SOURCE") {
                        desc = `${selectedSource.name}${selectedSource.rows > 0 ? ` (${selectedSource.rows} baris)` : ""}`;
                      } else if (st === "CLEAN") {
                        const cc = goal.autoConfig.CLEAN || {};
                        const parts: string[] = [];
                        if (cc.deduplicate) parts.push("hapus duplikat");
                        if (cc.fillNulls) parts.push("isi kosong");
                        if (cc.stripWhitespace) parts.push("trim spasi");
                        desc = parts.length > 0 ? `Bersihkan: ${parts.join(", ")}` : "Bersihkan data";
                      } else if (st === "VALIDATE") {
                        desc = "Validasi: flag baris error";
                      } else if (st === "AGGREGATE") {
                        const ac = goal.autoConfig.AGGREGATE || {};
                        desc = `Agregat${(ac as any).groupBy ? ` per ${(ac as any).groupBy}` : ""}`;
                      } else if (st === "OUTPUT") {
                        desc = `${layer}: ${displayTbl}`;
                      }

                      return (
                        <div key={i} className="flex flex-col items-center w-full max-w-xs">
                          {i > 0 && (
                            <div className="flex flex-col items-center">
                              <div className="w-0.5 h-4 bg-(--border-default)" />
                              <div className="w-3 h-3 rounded-full bg-white border border-(--emerald-700) flex items-center justify-center">
                                <span className="text-(--emerald-700) text-[6px]">▼</span>
                              </div>
                              <div className="w-0.5 h-2 bg-(--border-default)" />
                            </div>
                          )}

                          <StudioStepCard
                            className="w-full"
                            tier={isOutput ? layer : undefined}
                            header={
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-base">{si.icon}</span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-(--text-primary)">{si.label}</p>
                                  <p className="text-xs text-(--text-muted) truncate">{desc}</p>
                                </div>
                              </div>
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Pipeline name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-(--text-secondary)">
                    Nama Pipeline
                  </label>
                  <input aria-label="Nama Pipeline"
                    value={simplePipelineName}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-(--border-default) text-(--text-primary) text-sm"
                  />
                  <p className="text-xs text-(--text-muted)">
                    Nama otomatis dari sumber data & tujuan. Bisa diedit di Advanced Mode.
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col items-center gap-3 pt-2">
                  <button
                    onClick={handleSimpleRun}
                    disabled={simpleRunning}
                    className="px-8 py-3 rounded-xl bg-(--emerald-700) hover:bg-(--emerald-600) text-white text-sm font-semibold disabled:opacity-50 transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    {simpleRunning ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Menjalankan Pipeline...</span>
                      </>
                    ) : (
                      <>
                        <Play size={16} className="fill-current" />
                        <span>Jalankan Pipeline</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setSimpleStep(2)}
                      className="text-sm text-(--text-secondary) hover:text-(--text-primary) transition-colors cursor-pointer"
                    >
                      ← Kembali
                    </button>
                    <span className="text-(--border-strong)">•</span>
                    <button
                      onClick={() => setMode("advanced")}
                      className="text-sm text-(--emerald-700) font-medium hover:underline transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings size={14} />
                      <span>Buka di mode lanjutan</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* ── ADVANCED MODE: 3-column Studio Canvas ── */
        <div className="flex-1 flex overflow-hidden">
        {/* ── LEFT SIDEBAR: Toolbox (only when editing, not during template picker) ── */}
        {!showTemplates && (
        <aside className="w-56 shrink-0 border-r border-(--border-subtle) bg-(--bg-root) overflow-y-auto p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-(--text-primary) mb-3 flex items-center gap-1.5">
            <Wrench size={13} className="text-(--emerald-700)" />
            <span>Daftar Langkah</span>
          </h3>
          <p className="text-xs text-(--text-muted) -mt-2 mb-3">
            Klik jenis langkah untuk menambahkannya ke pipeline
          </p>
          {STEP_TYPES.map((step, i) => (
            <div key={step.type}>
              {step.type === "OUTPUT" && i > 0 && (
                <div className="my-2 border-t border-(--border-subtle)" />
              )}
              <button
                onClick={() => addNode(step.type)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white border border-(--border-subtle) hover:bg-(--emerald-tint) hover:border-(--emerald-700) transition-all text-left group cursor-pointer shadow-2xs"
              >
                <span className="w-6 h-6 rounded flex items-center justify-center bg-(--bg-sidebar) border border-(--border-subtle) text-(--emerald-700) shrink-0 group-hover:bg-white group-hover:border-(--emerald-border) transition-colors">
                  <StepIcon type={step.type} size={13} />
                </span>
                <span className="text-xs font-medium text-(--text-secondary) group-hover:text-(--emerald-700) transition-colors">
                  {step.label}
                </span>
              </button>
            </div>
          ))}
        </aside>
        )}

        {/* ── CENTER: Dotted Light Studio Canvas ── */}
        <main className="flex-1 overflow-y-auto p-6 studio-canvas" ref={canvasRef}>
          {/* Template picker */}
          {showTemplates && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-5 py-4">
              <div className="space-y-2">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) mx-auto mb-2">
                  <LayoutGrid size={22} />
                </div>
                <h2
                  className="text-2xl font-medium text-(--text-primary)"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Pilih Template Pipeline
                </h2>
                <p className="text-sm text-(--text-secondary) max-w-sm mx-auto">
                  Pilih template di bawah atau klik <span className="text-(--emerald-700) font-semibold">Kustom</span> untuk bikin dari nol
                </p>
                {prefilledSourceId && (
                  <p className="text-xs text-(--text-muted)">
                    Sumber: <span className="font-mono text-(--text-primary)">{prefilledSourceName}</span>
                  </p>
                )}
                {hasLakehouseSource && (
                  <p className="text-xs text-(--text-muted)">
                    Lakehouse: <span className="font-mono text-(--text-primary)">{prefilledSourceTable}</span>
                    <span
                      className="ml-1.5 text-xs font-bold px-1.5 py-0.5 rounded border"
                      style={
                        prefilledSourceLayer === "BRONZE"
                          ? { background: MEDALLION_BADGE_STYLES.BRONZE.bg, color: MEDALLION_BADGE_STYLES.BRONZE.text, borderColor: MEDALLION_BADGE_STYLES.BRONZE.border }
                          : prefilledSourceLayer === "SILVER"
                          ? { background: MEDALLION_BADGE_STYLES.SILVER.bg, color: MEDALLION_BADGE_STYLES.SILVER.text, borderColor: MEDALLION_BADGE_STYLES.SILVER.border }
                          : { background: MEDALLION_BADGE_STYLES.GOLD.bg, color: MEDALLION_BADGE_STYLES.GOLD.text, borderColor: MEDALLION_BADGE_STYLES.GOLD.border }
                      }
                    >
                      {prefilledSourceLayer}
                    </span>
                    {prefilledTargetLayer && (
                      <span className="ml-1">
                        →{" "}
                        <span
                          className="text-xs font-bold px-1.5 py-0.5 rounded border"
                          style={
                            prefilledTargetLayer === "GOLD"
                              ? { background: MEDALLION_BADGE_STYLES.GOLD.bg, color: MEDALLION_BADGE_STYLES.GOLD.text, borderColor: MEDALLION_BADGE_STYLES.GOLD.border }
                              : { background: MEDALLION_BADGE_STYLES.SILVER.bg, color: MEDALLION_BADGE_STYLES.SILVER.text, borderColor: MEDALLION_BADGE_STYLES.SILVER.border }
                          }
                        >
                          {prefilledTargetLayer}
                        </span>
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-w-3xl w-full">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => handleTemplateClick(tpl)}
                    className="text-left p-4 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) hover:shadow-md transition-all group cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) shrink-0">
                        <TemplateIcon templateId={tpl.id} size={16} />
                      </span>
                      <div>
                        <p className="font-bold text-xs text-(--text-primary) group-hover:text-(--emerald-700) transition-colors">
                          {tpl.label}
                        </p>
                        <p className="text-xs uppercase tracking-wider text-(--text-muted)">
                          {tpl.steps.length} langkah
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-(--text-secondary) leading-relaxed line-clamp-2">{tpl.desc}</p>
                    <div className="mt-2.5 flex items-center gap-1 flex-wrap">
                      {tpl.steps.map((s, i) => (
                        <span key={i} className="bg-(--bg-sidebar) border border-(--border-subtle) text-(--text-secondary) text-xs font-mono px-1.5 py-0.5 rounded">
                          {s.type}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}

                {/* Custom / from scratch */}
                <button
                  onClick={() => handleTemplateClick(null)}
                  className="text-left p-4 rounded-xl bg-white/90 border border-dashed border-(--border-strong) hover:bg-(--emerald-tint)/40 hover:border-(--emerald-700) transition-all group md:col-span-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) shrink-0">
                      <PenTool size={18} />
                    </div>
                    <div>
                      <p className="font-bold text-xs text-(--text-primary) group-hover:text-(--emerald-700) transition-colors">
                        Pipeline Kustom
                      </p>
                      <p className="text-xs text-(--text-muted)">
                        Mulai dari canvas kosong, tambah step manual dari toolbox
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Nodes canvas (when template hidden) */}
          {!showTemplates && nodes.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) mx-auto">
                <LayoutGrid size={28} />
              </div>
              <h3 className="text-lg font-semibold text-(--text-primary)">Kanvas Kosong</h3>
              <p className="text-sm text-(--text-secondary) max-w-xs">
                Klik jenis langkah dari daftar <span className="text-(--emerald-700) font-medium">di sebelah kiri</span> untuk mulai menyusun pipeline.
              </p>
              <button
                onClick={() => setShowTemplates(true)}
                className="px-4 py-2 rounded-xl text-sm bg-white border border-(--border-default) text-(--text-secondary) hover:border-(--emerald-700) hover:text-(--emerald-700) transition-all cursor-pointer"
              >
                ← Kembali ke Template
              </button>
            </div>
          )}

          {!showTemplates && nodes.length > 0 && (
            <div className="flex flex-col items-center gap-3 py-2">
              {/* Reset to templates link */}
              <button
                onClick={() => setShowTemplates(true)}
                className="text-xs text-(--text-muted) hover:text-(--emerald-700) transition-colors flex items-center gap-1 cursor-pointer"
              >
                ← Pilih template lain
              </button>
              {nodes.map((node, idx) => {
                const info = STEP_TYPES.find((s) => s.type === node.type)!;
                const isSelected = node.id === selectedId;
                const isOutput = node.type === "OUTPUT";
                const rawLayer = (node.config as ConfigState).outputLayer;
                const tier: MedallionTier | undefined =
                  isOutput && (rawLayer === "BRONZE" || rawLayer === "SILVER" || rawLayer === "GOLD")
                    ? rawLayer
                    : undefined;

                const activeConfigEntries = Object.entries(node.config).filter(
                  ([, v]) => v !== undefined && v !== null && v !== "" && v !== false
                );

                return (
                  <div key={node.id} className="flex flex-col items-center w-full max-w-md">
                    {/* Connecting line above (except first) */}
                    {idx > 0 && (
                      <div className="flex flex-col items-center gap-0.5 mb-2">
                        <div className="w-0.5 h-4 bg-(--border-strong)" />
                        <div className="w-3.5 h-3.5 rounded-full bg-white border border-(--emerald-700) flex items-center justify-center">
                          <span className="text-(--emerald-700) text-[6px]">▼</span>
                        </div>
                        <div className="w-0.5 h-2 bg-(--border-strong)" />
                      </div>
                    )}

                    {/* Node card using StudioStepCard */}
                    <StudioStepCard
                      selected={isSelected}
                      tier={tier}
                      onClick={() => setSelectedId(isSelected ? null : node.id)}
                      className="w-full group"
                      header={
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-(--emerald-tint) border border-(--emerald-border) text-(--emerald-700) shrink-0">
                            <StepIcon type={node.type} size={15} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-(--text-primary) truncate">{info.label}</p>
                            <p className="text-xs text-(--text-muted) font-mono">
                              Langkah #{node.order}
                            </p>
                          </div>
                        </div>
                      }
                      actions={
                        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveNode(node.id, "up");
                            }}
                            disabled={idx === 0}
                            className="p-1 rounded-md text-(--text-secondary) hover:text-(--text-primary) hover:bg-(--bg-sidebar) disabled:opacity-30 disabled:cursor-not-allowed text-xs cursor-pointer"
                            title="Naikkan"
                          >
                            ▲
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveNode(node.id, "down");
                            }}
                            disabled={idx === nodes.length - 1}
                            className="p-1 rounded-md text-(--text-secondary) hover:text-(--text-primary) hover:bg-(--bg-sidebar) disabled:opacity-30 disabled:cursor-not-allowed text-xs cursor-pointer"
                            title="Turunkan"
                          >
                            ▼
                          </button>
                        </div>
                      }
                    >
                      {activeConfigEntries.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {activeConfigEntries.map(([k, v]) => {
                            const display = typeof v === "boolean" ? k : `${k}: ${String(v).slice(0, 30)}`;
                            return (
                              <span
                                key={k}
                                className="bg-(--bg-sidebar) border border-(--border-subtle) text-(--text-secondary) text-xs font-mono px-1.5 py-0.5 rounded truncate max-w-44"
                              >
                                {display}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-(--text-muted)">Klik untuk konfigurasi langkah ini</span>
                      )}
                    </StudioStepCard>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* ── RIGHT PANEL: Inspector / Step Config (var(--bg-root)) ── */}
        <aside className="w-80 lg:w-96 shrink-0 border-l border-(--border-subtle) bg-(--bg-root) overflow-y-auto p-4">
          {selectedNode ? (
            <ConfigPanel
              node={selectedNode}
              config={selectedNode.config as ConfigState}
              onChange={updateConfig}
              onDelete={() => deleteNode(selectedNode.id)}
              availableColumns={availableColumns}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
              <div className="text-3xl">⚙️</div>
              <div>
                <h3 className="text-sm font-bold text-(--text-primary)">Penyusun Pipeline</h3>
                <p className="text-xs text-(--text-muted) mt-1">
                  Klik salah satu langkah untuk mengubah pengaturannya di sini.
                </p>
              </div>

              {/* Pipeline summary */}
              {nodes.length > 0 && (
                <div className="w-full rounded-xl p-4 space-y-3 bg-white border border-(--border-subtle) shadow-xs text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-(--text-muted)">Langkah Pipeline</span>
                    <span className="text-lg font-bold text-(--emerald-700)">{nodes.length}</span>
                  </div>

                  {/* Layer summary — show all OUTPUT layers */}
                  {nodes.filter(n => n.type === "OUTPUT").length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs uppercase tracking-wider text-(--text-muted)">Layer Output</span>
                      <div className="flex flex-wrap gap-1.5">
                        {nodes.filter(n => n.type === "OUTPUT").map((n, i) => {
                          const layer = ((n.config as ConfigState).outputLayer || "SILVER") as MedallionTier;
                          const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;
                          const tbl = (n.config as ConfigState).outputTable;
                          return (
                            <div
                              key={i}
                              style={{ background: badge.bg, borderColor: badge.border }}
                              className="border rounded-lg px-2.5 py-1.5 min-w-0"
                            >
                              <span style={{ color: badge.text }} className="text-xs font-bold uppercase tracking-wider">
                                {layer}
                              </span>
                              {tbl && <span className="text-xs text-(--text-secondary) ml-1 truncate block font-mono">{tbl}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Step mini-list */}
                  <div className="space-y-1.5 pt-1 border-t border-(--bg-subtle)">
                    {nodes.map((n, i) => {
                      const info = STEP_TYPES.find(s => s.type === n.type)!;
                      return (
                        <div key={n.id} className="flex items-center gap-2 text-xs">
                          <span>{info.icon}</span>
                          <span className="text-(--text-secondary) truncate flex-1">{info.label}</span>
                          <span className="text-(--text-muted) font-mono text-xs">#{i + 1}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}

export default function NewPipelinePage() {
  return (
    <Suspense fallback={<div className="h-screen bg-(--bg-root) flex items-center justify-center"><div className="text-(--text-muted) text-sm">Memuat...</div></div>}>
      <NewPipelineContent />
    </Suspense>
  );
}
