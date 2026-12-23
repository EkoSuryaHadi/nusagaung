"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Network,
  GitFork,
  ArrowRight,
  Database,
  Layers,
  Sparkles,
  AlertTriangle,
  Info,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Code2,
  ArrowDown,
  Activity,
  Check,
  Search,
} from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import ErrorState from "@/components/ui/ErrorState";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";

interface LineageNode {
  id: string;
  layer: string;
  tableName: string;
  displayName: string;
  rowsCount: number;
  qualityScore: number | null;
}

interface LineageEdge {
  id: string;
  source: string;
  target: string;
  pipelineId: number | null;
  transform: any;
}

const LAYER_CONFIG: Record<
  string,
  {
    name: string;
    badgeBg: string;
    badgeColor: string;
    border: string;
    activeBorder: string;
    desc: string;
  }
> = {
  BRONZE: {
    name: "Bronze Layer",
    badgeBg: MEDALLION_BADGE_STYLES.BRONZE.bg,
    badgeColor: MEDALLION_BADGE_STYLES.BRONZE.text,
    border: MEDALLION_BADGE_STYLES.BRONZE.border,
    activeBorder: "#0D5C46",
    desc: "Data mentah ingestion",
  },
  SILVER: {
    name: "Silver Layer",
    badgeBg: MEDALLION_BADGE_STYLES.SILVER.bg,
    badgeColor: MEDALLION_BADGE_STYLES.SILVER.text,
    border: MEDALLION_BADGE_STYLES.SILVER.border,
    activeBorder: "#0D5C46",
    desc: "Data bersih & tervalidasi",
  },
  GOLD: {
    name: "Gold Layer",
    badgeBg: MEDALLION_BADGE_STYLES.GOLD.bg,
    badgeColor: MEDALLION_BADGE_STYLES.GOLD.text,
    border: MEDALLION_BADGE_STYLES.GOLD.border,
    activeBorder: "#0D5C46",
    desc: "Agregat siap analitik",
  },
};

export default function LineagePage() {
  const router = useRouter();
  const [nodes, setNodes] = useState<LineageNode[]>([]);
  const [edges, setEdges] = useState<LineageEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<LineageNode | null>(null);
  const [impactAnalysis, setImpactAnalysis] = useState<any>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);

  // ── Column Lineage View State ──
  const [viewMode, setViewMode] = useState<"table" | "column">("table");
  const [selectedColumnTable, setSelectedColumnTable] = useState<string>("");
  const [columnLineageData, setColumnLineageData] = useState<any>(null);
  const [loadingColumnLineage, setLoadingColumnLineage] = useState(false);
  const [selectedColumnName, setSelectedColumnName] = useState<string | null>(null);
  const [columnSearchQuery, setColumnSearchQuery] = useState("");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetchLineage();
  }, []);

  async function fetchLineage() {
    try {
      const res = await authFetch("/api/lineage");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLoadError(false);
      setNodes(data.nodes || []);
      setEdges(data.edges || []);
    } catch (error) {
      console.error("Gagal memuat silsilah:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  async function fetchColumnLineage(tableIdStr: string) {
    if (!tableIdStr) return;
    setSelectedColumnTable(tableIdStr);
    setLoadingColumnLineage(true);
    setSelectedColumnName(null);
    try {
      const [layer, tableName] = tableIdStr.split(":");
      const res = await authFetch(
        `/api/lineage/columns?layer=${encodeURIComponent(layer)}&table=${encodeURIComponent(tableName)}`
      );
      if (res.ok) {
        const data = await res.json();
        setColumnLineageData(data);
        if (data.traces && data.traces.length > 0) {
          setSelectedColumnName(data.traces[0].targetColumn);
        }
      } else {
        setColumnLineageData(null);
      }
    } catch (err) {
      console.error("Failed to fetch column lineage:", err);
      setColumnLineageData(null);
    } finally {
      setLoadingColumnLineage(false);
    }
  }

  async function analyzeImpact(node: LineageNode) {
    setSelectedNode(node);
    setLoadingImpact(true);
    try {
      const [layer, tableName] = node.id.split(":");
      const res = await authFetch(
        `/api/lineage/impact?layer=${encodeURIComponent(layer)}&table=${encodeURIComponent(tableName)}`
      );
      const data = await res.json();
      setImpactAnalysis(data);
    } catch (error) {
      console.error("Failed to analyze impact:", error);
    } finally {
      setLoadingImpact(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-6 py-10">
        <div className="skeleton" style={{ width: 180, height: 32, marginBottom: 12 }} />
        <div className="skeleton" style={{ width: 340, height: 18, marginBottom: 36 }} />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card" style={{ height: 420 }} />
          <div className="card" style={{ height: 420 }} />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-10">
        <ErrorState title="Silsilah data gagal dimuat" onRetry={fetchLineage} />
      </div>
    );
  }

  // Group nodes by layer
  const nodesByLayer = nodes.reduce(
    (acc, node) => {
      const l = (node.layer || "BRONZE").toUpperCase();
      if (!acc[l]) acc[l] = [];
      acc[l].push(node);
      return acc;
    },
    {} as Record<string, LineageNode[]>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col page-enter">
      {/* ── Studio Header Bar ── */}
      <StudioHeaderBar
        title="Silsilah Data & Hubungan"
        subtitle="Visualisasi ketergantungan data end-to-end, alur transformasi Medallion, dan simulasi dampak perubahan tabel."
        centerSlot={
          <div className="inline-flex p-1 bg-[#F4F0E8] rounded-lg border border-[#EAE5DA] gap-1">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-[#0D5C46] text-white shadow-xs"
                  : "text-[#57534A] hover:text-[#1C1B18]"
              }`}
            >
              <Layers size={14} />
              Aliran Tabel (Table Flow)
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("column");
                if (!selectedColumnTable && nodes.length > 0) {
                  const preferred = nodes.find((n) => n.layer === "GOLD") || nodes.find((n) => n.layer === "SILVER") || nodes[0];
                  if (preferred) fetchColumnLineage(preferred.id);
                }
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewMode === "column"
                  ? "bg-[#0D5C46] text-white shadow-xs"
                  : "text-[#57534A] hover:text-[#1C1B18]"
              }`}
            >
              <GitFork size={14} />
              Silsilah Kolom (Column Lineage)
            </button>
          </div>
        }
        actions={
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#EAE5DA]">
            {(["BRONZE", "SILVER", "GOLD"] as const).map((l) => (
              <div key={l} className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: LAYER_CONFIG[l]?.badgeColor }}
                />
                <span className="text-xs text-[#57534A] font-medium">
                  {LAYER_CONFIG[l]?.name.split(" ")[0]}
                </span>
              </div>
            ))}
          </div>
        }
      />

      <div className="max-w-7xl w-full mx-auto px-6 py-6 flex-1 flex flex-col gap-6">
        {viewMode === "column" && (
          <div className="flex items-center justify-end gap-3 flex-wrap">
            <label className="text-xs text-[#57534A] font-medium">
              Pilih Tabel Target:
            </label>
            <select aria-label="Pilih Tabel Target"
              value={selectedColumnTable}
              onChange={(e) => fetchColumnLineage(e.target.value)}
              className="input select text-xs bg-white border-[#DDD6C7] text-[#1C1B18]"
              style={{ minWidth: 240, padding: "7px 12px" }}
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.layer} • {n.displayName || n.tableName} ({n.rowsCount.toLocaleString()} baris)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => fetchColumnLineage(selectedColumnTable)}
              disabled={loadingColumnLineage || !selectedColumnTable}
              className="btn btn-secondary text-xs"
              style={{ padding: "7px 12px" }}
              title="Muat ulang silsilah kolom"
            >
              <RefreshCw size={13} className={loadingColumnLineage ? "animate-spin" : ""} />
            </button>
          </div>
        )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODE 1: TABLE-LEVEL LINEAGE CANVAS                             */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {viewMode === "table" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-0 items-stretch rounded-xl border border-[#EAE5DA] overflow-hidden bg-white shadow-xs">
          {/* Left Column: Dotted Light Studio Canvas */}
          <div className="lg:col-span-2 studio-canvas p-7 flex flex-col gap-7">
          {["BRONZE", "SILVER", "GOLD"].map((layer, layerIdx) => {
            const cfg = LAYER_CONFIG[layer];
            const layerNodes = nodesByLayer[layer] || [];

            return (
              <div key={layer} className="flex flex-col gap-3.5">
                {/* Layer Title */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wider border"
                      style={{
                        background: cfg.badgeBg,
                        color: cfg.badgeColor,
                        borderColor: cfg.border,
                      }}
                    >
                      {layer} LAYER
                    </span>
                    <span className="text-xs text-[#6E685C]">
                      {cfg.desc}
                    </span>
                  </div>
                  <span className="text-xs text-[#6E685C] font-mono">
                    {layerNodes.length} tabel
                  </span>
                </div>

                {/* Nodes list */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {layerNodes.map((node) => {
                    const isSelected = selectedNode?.id === node.id;

                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => analyzeImpact(node)}
                        className={`bg-white rounded-xl p-4 text-left transition-all cursor-pointer relative ${
                          isSelected
                            ? "border-2 border-[#0D5C46] ring-2 ring-[#E6F2EE] shadow-md"
                            : "border border-[#DDD6C7] hover:border-[#0D5C46] shadow-xs"
                        }`}
                        style={{
                          borderLeftWidth: 4,
                          borderLeftColor: isSelected ? "#0D5C46" : cfg.badgeColor,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span
                            className={`text-sm font-medium truncate max-w-[170px] ${
                              isSelected ? "text-[#0D5C46]" : "text-[#1C1B18]"
                            }`}
                            title={node.displayName || node.tableName}
                          >
                            {node.displayName || node.tableName}
                          </span>
                          {node.qualityScore != null && (
                            <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]">
                              {node.qualityScore.toFixed(0)}%
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#6E685C]">
                          <span>{node.rowsCount.toLocaleString("id-ID")} baris</span>
                          <span className="text-xs font-medium text-[#0D5C46]">Analisis →</span>
                        </div>
                      </button>
                    );
                  })}

                  {layerNodes.length === 0 && (
                    <div className="col-span-full py-5 px-5 rounded-xl bg-white/80 border border-dashed border-[#DDD6C7] text-[#6E685C] text-xs text-center">
                      Belum ada tabel pada {cfg.name.toLowerCase()}
                    </div>
                  )}
                </div>

                {layerIdx < 2 && (
                  <div className="flex justify-center py-1">
                    <div className="w-0.5 h-5 bg-[#C7BFA9]" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Connected Edges (Data Flows) */}
          {edges.length > 0 && (
            <div className="border-t border-[#EAE5DA] pt-5 mt-2">
              <h3 className="text-xs font-semibold text-[#57534A] mb-3 uppercase tracking-wider">
                Aliran Data Aktif ({edges.length})
              </h3>
              <div className="flex flex-col gap-2">
                {edges.slice(0, 8).map((edge) => {
                  const isEdgeActive =
                    selectedNode != null &&
                    (edge.source === selectedNode.id || edge.target === selectedNode.id);
                  return (
                    <div
                      key={edge.id}
                      className={`flex items-center justify-between px-3.5 py-2 rounded-lg text-xs border transition-colors ${
                        isEdgeActive
                          ? "bg-[#E6F2EE] border-[#0D5C46]"
                          : "bg-white border-[#EAE5DA]"
                      }`}
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="font-mono text-xs text-[#57534A] truncate">
                          {edge.source}
                        </span>
                        <ArrowRight
                          size={13}
                          style={{ color: isEdgeActive ? "#0D5C46" : "#C7BFA9", flexShrink: 0 }}
                        />
                        <span
                          className={`font-mono text-xs font-medium truncate ${
                            isEdgeActive ? "text-[#0D5C46]" : "text-[#1C1B18]"
                          }`}
                        >
                          {edge.target}
                        </span>
                      </div>
                      {edge.pipelineId && (
                        <Link
                          href={`/pipelines/${edge.pipelineId}`}
                          className="text-xs px-2 py-0.5 rounded bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6] hover:bg-[#D5EBE3] inline-flex items-center gap-1 shrink-0 font-medium"
                        >
                          Pipeline #{edge.pipelineId}
                          <ExternalLink size={10} />
                        </Link>
                      )}
                    </div>
                  );
                })}
                {edges.length > 8 && (
                  <p className="text-xs text-[#6E685C] mt-1">
                    +{edges.length - 8} koneksi aliran lainnya
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Impact Analysis Inspector Panel (#FAF8F5) */}
        <div className="bg-[#FAF8F5] border-t lg:border-t-0 lg:border-l border-[#EAE5DA] p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <GitFork size={18} className="text-[#0D5C46]" />
            <h2
              className="text-xl font-normal text-[#1C1B18] m-0"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Analisis Dampak (Impact)
            </h2>
          </div>

          {selectedNode ? (
            loadingImpact ? (
              <div className="py-8 text-center text-[#6E685C] text-sm">
                <RefreshCw size={20} className="animate-spin mx-auto mb-3 text-[#0D5C46]" />
                Menganalisis ketergantungan tabel...
              </div>
            ) : impactAnalysis ? (
              <div className="flex flex-col gap-5">
                {/* Selected Table Card */}
                <div className="p-4 rounded-xl bg-white border border-[#DDD6C7]">
                  <p className="text-xs text-[#6E685C] uppercase tracking-wider m-0 mb-1">
                    Tabel Terpilih
                  </p>
                  <p className="text-base font-semibold text-[#0D5C46] m-0">
                    {selectedNode.displayName || selectedNode.tableName}
                  </p>
                  <p className="text-xs text-[#57534A] mt-1 m-0">
                    Layer: {selectedNode.layer} · {selectedNode.rowsCount.toLocaleString("id-ID")} baris
                  </p>
                </div>

                {/* Downstream Impact Alert if count > 0 */}
                {impactAnalysis.impactCount > 0 && (
                  <div className="p-3.5 rounded-xl bg-[#FDF0EB] border border-[#F3CEBF] flex items-start gap-2.5 text-[#9E472A] text-xs leading-relaxed">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <div>
                      <strong>Perhatian:</strong> Perubahan atau penghapusan tabel ini akan berdampak langsung pada{" "}
                      <strong>{impactAnalysis.impactCount} tabel downstream</strong>.
                    </div>
                  </div>
                )}

                {/* Downstream Tables */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E685C] mb-2.5">
                    Dependensi Hilir ({impactAnalysis.downstream?.length || 0})
                  </h3>
                  {impactAnalysis.downstream?.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {impactAnalysis.downstream.map((d: any, i: number) => (
                        <div
                          key={i}
                          className="px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5DA] text-xs"
                        >
                          <div className="font-medium text-[#1C1B18]">
                            {d.tableName}
                          </div>
                          <div className="text-xs text-[#6E685C] mt-0.5">
                            {d.layer} · Alur: {d.path?.join(" → ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6E685C] m-0">
                      Tidak ada dependensi downstream terikat.
                    </p>
                  )}
                </div>

                {/* Upstream Sources */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E685C] mb-2.5">
                    Sumber Hulu ({impactAnalysis.upstream?.length || 0})
                  </h3>
                  {impactAnalysis.upstream?.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {impactAnalysis.upstream.map((u: any, i: number) => (
                        <div
                          key={i}
                          className="px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5DA] text-xs"
                        >
                          <div className="font-medium text-[#1C1B18]">
                            {u.tableName}
                          </div>
                          <div className="text-xs text-[#6E685C] mt-0.5">
                            Layer: {u.layer}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6E685C] m-0">
                      Tabel sumber awal (tidak ada upstream).
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[#6E685C] text-xs">Gagal memuat analisis dampak.</p>
            )
          ) : (
            <div className="py-10 px-4 text-center text-[#6E685C]">
              <Layers size={32} className="mx-auto mb-3 text-[#C7BFA9]" />
              <p className="text-sm font-medium mb-1.5 text-[#57534A]">
                Pilih Tabel di Canvas
              </p>
              <p className="text-xs text-[#6E685C]">
                Klik salah satu tabel Medallion di sisi kiri untuk meninjau relasi upstream dan downstream.
              </p>
            </div>
          )}
        </div>
      </div>
    )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODE 2: COLUMN-LEVEL LINEAGE EXPLORER                         */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {viewMode === "column" && (
        <div className="flex flex-col gap-6">
          {loadingColumnLineage ? (
            <div className="card p-12 text-center">
              <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-[#0D5C46]" />
              <p className="text-[#57534A] text-sm m-0">
                Menelusuri ketergantungan dan silsilah kolom...
              </p>
            </div>
          ) : !columnLineageData ? (
            <div className="card p-12 text-center">
              <GitFork size={32} className="mx-auto mb-3 text-[#6E685C]" />
              <p className="text-[#57534A] text-base font-medium mb-1.5">
                Pilih Tabel untuk Melihat Silsilah Kolom
              </p>
              <p className="text-[#6E685C] text-xs m-0">
                Pilih tabel pada dropdown di atas untuk menganalisis asal-usul rumus, casting, dan transformasi per kolom.
              </p>
            </div>
          ) : (
            <>
              {/* Summary Stats Banner */}
              <div className="card grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 px-6 py-4 bg-white border-[#EAE5DA]">
                <div>
                  <span className="text-xs text-[#6E685C] uppercase">Tabel Target</span>
                  <div className="text-sm font-semibold text-[#0D5C46] mt-0.5 truncate">
                    {columnLineageData.targetTable.layer}.{columnLineageData.targetTable.tableName}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-[#6E685C] uppercase">Sumber Asal (Upstream)</span>
                  <div className="text-sm font-medium text-[#1C1B18] mt-0.5 truncate">
                    {columnLineageData.upstreamSource.layer}.{columnLineageData.upstreamSource.table}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-[#6E685C] uppercase">Pipeline Pembangkit</span>
                  <div className="text-sm font-medium text-[#0D5C46] mt-0.5 truncate">
                    {columnLineageData.pipeline?.name || "Langsung / Eksternal"}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-[#6E685C] uppercase">Total Kolom</span>
                  <div className="text-sm font-semibold text-[#1C1B18] mt-0.5">
                    {columnLineageData.summary.totalColumns} kolom
                  </div>
                </div>
                <div>
                  <span className="text-xs text-[#6E685C] uppercase">Rumus &amp; Transform</span>
                  <div className="text-sm font-medium text-[#8F5B14] mt-0.5">
                    {columnLineageData.summary.formulasCount} formula, {columnLineageData.summary.safeCastsCount} konversi tipe
                  </div>
                </div>
              </div>

              {/* 2-Pane Column Explorer */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Pane: Columns List (4 cols) */}
                <div className="lg:col-span-4 card p-5 flex flex-col gap-3.5 max-h-[680px] overflow-y-auto bg-[#FAF8F5]">
                  <div className="flex items-center justify-between">
                    <h3 className="m-0 text-sm text-[#1C1B18] font-semibold">
                      Daftar Kolom ({columnLineageData.traces.length})
                    </h3>
                  </div>

                  {/* Search filter */}
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6E685C]"
                    />
                    <input aria-label="Cari kolom"
                      type="text"
                      value={columnSearchQuery}
                      onChange={(e) => setColumnSearchQuery(e.target.value)}
                      placeholder="Cari kolom..."
                      className="input text-xs bg-white pl-8 w-full"
                    />
                  </div>

                  {/* Columns */}
                  <div className="flex flex-col gap-1.5">
                    {columnLineageData.traces
                      .filter((t: any) => t.targetColumn.toLowerCase().includes(columnSearchQuery.toLowerCase()))
                      .map((trace: any) => {
                        const isSelected = (selectedColumnName || columnLineageData.traces[0]?.targetColumn) === trace.targetColumn;
                        return (
                          <button
                            key={trace.targetColumn}
                            type="button"
                            onClick={() => setSelectedColumnName(trace.targetColumn)}
                            className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                              isSelected
                                ? "border-[#0D5C46] bg-[#E6F2EE]"
                                : "border-[#EAE5DA] bg-white hover:border-[#DDD6C7]"
                            }`}
                          >
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span className={`text-xs truncate ${isSelected ? "font-semibold text-[#0D5C46]" : "font-medium text-[#1C1B18]"}`}>
                                {trace.targetColumn}
                              </span>
                              <span className="text-xs text-[#6E685C] font-mono">
                                {trace.dataType}
                              </span>
                            </div>

                            {/* Badge */}
                            <span
                              className="text-xs px-1.5 py-0.5 rounded font-semibold uppercase shrink-0"
                              style={{
                                background:
                                  trace.transformationType === "FORMULA"
                                    ? "#FCF5E3"
                                    : trace.transformationType === "SAFE_CAST"
                                    ? "#E6F2EE"
                                    : trace.transformationType === "STRING_OP"
                                    ? "#EEF2F6"
                                    : trace.transformationType === "COALESCE"
                                    ? "#FDF0EB"
                                    : "#F4F0E8",
                                color:
                                  trace.transformationType === "FORMULA"
                                    ? "#8F5B14"
                                    : trace.transformationType === "SAFE_CAST"
                                    ? "#0D5C46"
                                    : trace.transformationType === "STRING_OP"
                                    ? "#3F4E63"
                                    : trace.transformationType === "COALESCE"
                                    ? "#9E472A"
                                    : "#6E685C",
                              }}
                            >
                              {trace.transformationType}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Right Pane: Detailed Visual Trace DAG (8 cols) */}
                <div className="lg:col-span-8 flex flex-col gap-5">
                  {(() => {
                    const activeTrace =
                      columnLineageData.traces.find((t: any) => t.targetColumn === (selectedColumnName || columnLineageData.traces[0]?.targetColumn)) ||
                      columnLineageData.traces[0];

                    if (!activeTrace) return null;

                    return (
                      <div className="rounded-xl border border-[#EAE5DA] bg-white overflow-hidden shadow-xs">
                        {/* Header */}
                        <div className="flex items-center justify-between border-b border-[#EAE5DA] px-6 py-4 bg-[#FAF8F5]">
                          <div>
                            <span className="text-xs text-[#6E685C] uppercase tracking-wider">
                              Analisis Silsilah Kolom
                            </span>
                            <h2 className="mt-1 mb-0 text-lg font-semibold text-[#1C1B18] font-mono">
                              {activeTrace.targetColumn}
                            </h2>
                          </div>
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#FCF5E3] text-[#8F5B14] border border-[#EAD096]">
                            {activeTrace.transformationType}
                          </span>
                        </div>

                        {/* 3-Tier Visual Flow Canvas */}
                        <div className="studio-canvas p-6 flex flex-col gap-6">
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3">
                          {/* 1. Source Columns Node */}
                          <div className="bg-white rounded-xl p-4 border border-[#F3CEBF] shadow-xs flex flex-col gap-2">
                            <span className="text-xs font-semibold text-[#9E472A] uppercase">
                              1. Kolom Sumber ({activeTrace.sourceLayer})
                            </span>
                            <span className="text-xs text-[#57534A] font-medium">
                              {activeTrace.sourceTable}
                            </span>
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {activeTrace.sourceColumns.map((sc: string) => (
                                <span
                                  key={sc}
                                  className="text-xs font-mono px-2 py-0.5 rounded bg-[#FDF0EB] text-[#9E472A] border border-[#F3CEBF]"
                                >
                                  {sc}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Arrow 1 */}
                          <div className="flex justify-center">
                            <ArrowRight size={20} className="text-[#0D5C46]" />
                          </div>

                          {/* 2. Transformation Engine Node */}
                          <div className="bg-white rounded-xl p-4 border border-[#EAD096] shadow-xs flex flex-col gap-2">
                            <div className="flex items-center gap-1.5">
                              <Code2 size={15} className="text-[#8F5B14]" />
                              <span className="text-xs font-semibold text-[#8F5B14] uppercase">
                                2. Transformasi / Rumus
                              </span>
                            </div>
                            <div className="px-2.5 py-2 rounded bg-[#F4F0E8] border border-[#DDD6C7] font-mono text-xs text-[#1C1B18] break-all">
                              {activeTrace.expression}
                            </div>
                            {activeTrace.pipelineName && (
                              <span className="text-xs text-[#6E685C]">
                                Pipeline: {activeTrace.pipelineName}
                              </span>
                            )}
                          </div>

                          {/* Arrow 2 */}
                          <div className="flex justify-center">
                            <ArrowRight size={20} className="text-[#0D5C46]" />
                          </div>

                          {/* 3. Target Output Column Node */}
                          <div className="bg-white rounded-xl p-4 border border-[#BCE3D6] shadow-xs flex flex-col gap-2">
                            <span className="text-xs font-semibold text-[#0D5C46] uppercase">
                              3. Kolom Akhir ({columnLineageData.targetTable.layer})
                            </span>
                            <span className="text-xs text-[#57534A] font-medium">
                              {columnLineageData.targetTable.tableName}
                            </span>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs font-mono font-semibold text-[#0D5C46]">
                                {activeTrace.targetColumn}
                              </span>
                              <span className="text-xs text-[#6E685C]">
                                ({activeTrace.dataType})
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Plain Language Narrative Explanation */}
                        <div className="px-5 py-4 rounded-xl bg-white border border-[#EAE5DA] text-xs leading-relaxed text-[#57534A]">
                          <span className="font-semibold text-[#0D5C46]">Penjelasan Alur: </span>
                          {activeTrace.transformationType === "FORMULA" ? (
                            <span>
                              Kolom <strong className="text-[#1C1B18]">{activeTrace.targetColumn}</strong> pada tabel{" "}
                              <strong className="text-[#1C1B18]">{columnLineageData.targetTable.layer}.{columnLineageData.targetTable.tableName}</strong> dihitung secara dinamis melalui formula matematis{" "}
                              <code className="text-[#8F5B14] bg-[#F4F0E8] border border-[#EAE5DA] px-1.5 py-0.5 rounded font-mono">
                                {activeTrace.expression}
                              </code>{" "}
                              dari kolom input:{" "}
                              <strong className="text-[#1C1B18]">{activeTrace.sourceColumns.join(", ")}</strong> pada sumber{" "}
                              <em>{activeTrace.sourceLayer}.{activeTrace.sourceTable}</em>.
                            </span>
                          ) : activeTrace.transformationType === "SAFE_CAST" ? (
                            <span>
                              Kolom <strong className="text-[#1C1B18]">{activeTrace.targetColumn}</strong> dikonversi tipe datanya secara aman menggunakan aturan{" "}
                              <code className="text-[#0D5C46] bg-[#F4F0E8] border border-[#EAE5DA] px-1.5 py-0.5 rounded font-mono">
                                {activeTrace.expression}
                              </code>{" "}
                              untuk menjamin integritas data numerik / tanggal di level Lakehouse.
                            </span>
                          ) : activeTrace.transformationType === "STRING_OP" ? (
                            <span>
                              Kolom <strong className="text-[#1C1B18]">{activeTrace.targetColumn}</strong> distandarisasi menggunakan operasi teks{" "}
                              <code className="text-[#3F4E63] bg-[#F4F0E8] border border-[#EAE5DA] px-1.5 py-0.5 rounded font-mono">
                                {activeTrace.expression}
                              </code>.
                            </span>
                          ) : (
                            <span>
                              Kolom <strong className="text-[#1C1B18]">{activeTrace.targetColumn}</strong> diteruskan langsung (Direct Pass-Through) dari kolom input tanpa perubahan logika bisnis.
                            </span>
                          )}
                        </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
