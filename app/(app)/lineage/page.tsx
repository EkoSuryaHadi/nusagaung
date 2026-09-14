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
    badgeBg: "var(--clay-dim)",
    badgeColor: "var(--clay-400)",
    border: "rgba(184, 92, 58, 0.25)",
    activeBorder: "var(--clay-400)",
    desc: "Data mentah ingestion",
  },
  SILVER: {
    name: "Silver Layer",
    badgeBg: "rgba(168, 154, 132, 0.10)",
    badgeColor: "var(--text-secondary)",
    border: "var(--border-default)",
    activeBorder: "var(--text-primary)",
    desc: "Data bersih & tervalidasi",
  },
  GOLD: {
    name: "Gold Layer",
    badgeBg: "var(--gold-dim)",
    badgeColor: "var(--gold-400)",
    border: "var(--gold-glow)",
    activeBorder: "var(--gold-400)",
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
      const data = await res.json();
      setNodes(data.nodes || []);
      setEdges(data.edges || []);
    } catch (error) {
      console.error("Failed to fetch lineage:", error);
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
    <div className="max-w-7xl mx-auto px-6 py-10 page-enter" style={{ display: "flex", flexDirection: "column", gap: 32 }}>
      {/* ── Page Header ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <Network size={22} style={{ color: "var(--gold-400)" }} />
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(28px, 4vw, 40px)",
                fontWeight: 400,
                fontStyle: "italic",
                color: "var(--gold-400)",
                lineHeight: 1.15,
                margin: 0,
              }}
            >
              Data Lineage & Hubungan
            </h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: 15, margin: 0, fontWeight: 300, maxWidth: 680 }}>
            Visualisasi ketergantungan data end-to-end, alur transformasi Medallion, dan simulasi dampak perubahan tabel terhadap downstream.
          </p>
        </div>

        {/* Legend */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "8px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {["BRONZE", "SILVER", "GOLD"].map((l) => (
            <div key={l} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: LAYER_CONFIG[l]?.badgeColor,
                }}
              />
              <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 500 }}>
                {LAYER_CONFIG[l]?.name.split(" ")[0]}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── View Mode Switcher ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div
          style={{
            display: "inline-flex",
            padding: "4px",
            background: "var(--bg-surface)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-subtle)",
            gap: "4px",
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode("table")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "var(--radius-sm)",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              border: "none",
              transition: "all 0.2s ease",
              background: viewMode === "table" ? "var(--gold-400)" : "transparent",
              color: viewMode === "table" ? "#12110f" : "var(--text-secondary)",
            }}
          >
            <Layers size={15} />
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
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "var(--radius-sm)",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              border: "none",
              transition: "all 0.2s ease",
              background: viewMode === "column" ? "var(--gold-400)" : "transparent",
              color: viewMode === "column" ? "#12110f" : "var(--text-secondary)",
            }}
          >
            <GitFork size={15} />
            Silsilah Kolom (Column Lineage)
          </button>
        </div>

        {viewMode === "column" && (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <label style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
              Pilih Tabel Target:
            </label>
            <select
              value={selectedColumnTable}
              onChange={(e) => fetchColumnLineage(e.target.value)}
              className="input select text-xs"
              style={{ minWidth: 220, padding: "7px 12px" }}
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
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODE 1: TABLE-LEVEL LINEAGE CANVAS                             */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {viewMode === "table" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Lineage Flow Canvas */}
          <div className="lg:col-span-2 card-raised" style={{ padding: "28px", display: "flex", flexDirection: "column", gap: 28 }}>
          {["BRONZE", "SILVER", "GOLD"].map((layer, layerIdx) => {
            const cfg = LAYER_CONFIG[layer];
            const layerNodes = nodesByLayer[layer] || [];

            return (
              <div key={layer} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Layer Title */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        padding: "3px 10px",
                        borderRadius: "20px",
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: "0.04em",
                        background: cfg.badgeBg,
                        color: cfg.badgeColor,
                        border: `1px solid ${cfg.border}`,
                      }}
                    >
                      {layer} LAYER
                    </span>
                    <span style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 300 }}>
                      {cfg.desc}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {layerNodes.length} tabel
                  </span>
                </div>

                {/* Nodes list */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
                  {layerNodes.map((node) => {
                    const isSelected = selectedNode?.id === node.id;

                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => analyzeImpact(node)}
                        className={`card text-left transition-all ${isSelected ? "echo-ring" : ""}`}
                        style={{
                          padding: "16px",
                          cursor: "pointer",
                          background: isSelected ? "var(--bg-elevated)" : "var(--bg-surface)",
                          borderColor: isSelected ? cfg.activeBorder : cfg.border,
                          borderLeftWidth: 3,
                          borderLeftColor: cfg.badgeColor,
                          position: "relative",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                          <span
                            style={{
                              fontSize: 14,
                              fontWeight: 500,
                              color: isSelected ? "var(--gold-400)" : "var(--text-primary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              maxWidth: 160,
                            }}
                            title={node.displayName || node.tableName}
                          >
                            {node.displayName || node.tableName}
                          </span>
                          {node.qualityScore != null && (
                            <span
                              style={{
                                fontSize: 10,
                                padding: "1px 6px",
                                borderRadius: "4px",
                                background: "var(--sage-dim)",
                                color: "var(--sage-400)",
                                border: "1px solid rgba(77, 124, 90, 0.3)",
                              }}
                            >
                              {node.qualityScore.toFixed(0)}%
                            </span>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}>
                          <span>{node.rowsCount.toLocaleString("id-ID")} baris</span>
                          <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Analisis →</span>
                        </div>
                      </button>
                    );
                  })}

                  {layerNodes.length === 0 && (
                    <div
                      style={{
                        gridColumn: "1 / -1",
                        padding: "18px 20px",
                        borderRadius: "var(--radius-md)",
                        background: "var(--bg-surface)",
                        border: "1px dashed var(--border-subtle)",
                        color: "var(--text-muted)",
                        fontSize: 13,
                        textAlign: "center",
                      }}
                    >
                      Belum ada tabel pada {cfg.name.toLowerCase()}
                    </div>
                  )}
                </div>

                {layerIdx < 2 && (
                  <div style={{ display: "flex", justifyContent: "center", padding: "4px 0" }}>
                    <div style={{ width: 1, height: 16, background: "var(--border-subtle)" }} />
                  </div>
                )}
              </div>
            );
          })}

          {/* Connected Edges (Data Flows) */}
          {edges.length > 0 && (
            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 20, marginTop: 10 }}>
              <h3 style={{ fontSize: 13, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Aliran Data Aktif ({edges.length})
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {edges.slice(0, 8).map((edge) => (
                  <div
                    key={edge.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 14px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: 13,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, overflow: "hidden" }}>
                      <span className="font-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        {edge.source}
                      </span>
                      <ArrowRight size={13} style={{ color: "var(--gold-400)", flexShrink: 0 }} />
                      <span className="font-mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                        {edge.target}
                      </span>
                    </div>
                    {edge.pipelineId && (
                      <Link
                        href={`/pipelines/${edge.pipelineId}`}
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: "4px",
                          background: "var(--gold-dim)",
                          color: "var(--gold-400)",
                          textDecoration: "none",
                          border: "1px solid var(--gold-glow)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        Pipeline #{edge.pipelineId}
                        <ExternalLink size={10} />
                      </Link>
                    )}
                  </div>
                ))}
                {edges.length > 8 && (
                  <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0 0" }}>
                    +{edges.length - 8} koneksi aliran lainnya
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Impact Analysis Panel */}
        <div className="card-glow" style={{ padding: "28px", position: "sticky", top: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <GitFork size={18} style={{ color: "var(--gold-400)" }} />
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 400,
                color: "var(--text-primary)",
                margin: 0,
              }}
            >
              Analisis Dampak (Impact)
            </h2>
          </div>

          {selectedNode ? (
            loadingImpact ? (
              <div style={{ padding: "32px 0", textAlign: "center", color: "var(--text-muted)", fontSize: 14 }}>
                <RefreshCw size={20} className="animate-spin" style={{ margin: "0 auto 12px", color: "var(--gold-400)" }} />
                Menganalisis ketergantungan tabel...
              </div>
            ) : impactAnalysis ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {/* Selected Table Card */}
                <div
                  style={{
                    padding: "14px 18px",
                    borderRadius: "var(--radius-md)",
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-default)",
                  }}
                >
                  <p style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em", margin: "0 0 4px 0" }}>
                    Tabel Terpilih
                  </p>
                  <p style={{ fontSize: 16, fontWeight: 500, color: "var(--gold-400)", margin: 0 }}>
                    {selectedNode.displayName || selectedNode.tableName}
                  </p>
                  <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "4px 0 0 0" }}>
                    Layer: {selectedNode.layer} · {selectedNode.rowsCount.toLocaleString("id-ID")} baris
                  </p>
                </div>

                {/* Downstream Impact Alert if count > 0 */}
                {impactAnalysis.impactCount > 0 && (
                  <div
                    style={{
                      padding: "14px 16px",
                      borderRadius: "var(--radius-md)",
                      background: "var(--clay-dim)",
                      border: "1px solid rgba(184, 92, 58, 0.35)",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      color: "var(--clay-400)",
                      fontSize: 13,
                    }}
                  >
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>Perhatian:</strong> Perubahan atau penghapusan tabel ini akan berdampak langsung pada{" "}
                      <strong>{impactAnalysis.impactCount} tabel downstream</strong>.
                    </div>
                  </div>
                )}

                {/* Downstream Tables */}
                <div>
                  <h3 style={{ fontSize: 12, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", marginBottom: 10 }}>
                    Downstream Dependencies ({impactAnalysis.downstream?.length || 0})
                  </h3>
                  {impactAnalysis.downstream?.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {impactAnalysis.downstream.map((d: any, i: number) => (
                        <div
                          key={i}
                          style={{
                            padding: "10px 14px",
                            borderRadius: "var(--radius-sm)",
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 13,
                          }}
                        >
                          <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>
                            {d.tableName}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                            {d.layer} · Alur: {d.path?.join(" → ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
                      Tidak ada dependensi downstream terikat.
                    </p>
                  )}
                </div>

                {/* Upstream Sources */}
                <div>
                  <h3 style={{ fontSize: 12, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", marginBottom: 10 }}>
                    Upstream Sources ({impactAnalysis.upstream?.length || 0})
                  </h3>
                  {impactAnalysis.upstream?.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {impactAnalysis.upstream.map((u: any, i: number) => (
                        <div
                          key={i}
                          style={{
                            padding: "10px 14px",
                            borderRadius: "var(--radius-sm)",
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 13,
                          }}
                        >
                          <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>
                            {u.tableName}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                            Layer: {u.layer}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
                      Tabel sumber awal (tidak ada upstream).
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Gagal memuat analisis dampak.</p>
            )
          ) : (
            <div style={{ padding: "40px 16px", textAlign: "center", color: "var(--text-muted)" }}>
              <Layers size={32} style={{ margin: "0 auto 12px", color: "var(--border-default)", opacity: 0.6 }} />
              <p style={{ fontSize: 14, margin: "0 0 6px 0", color: "var(--text-secondary)" }}>
                Pilih Tabel di Canvas
              </p>
              <p style={{ fontSize: 12, margin: 0, color: "var(--text-muted)" }}>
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
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {loadingColumnLineage ? (
            <div className="card" style={{ padding: "48px", textAlign: "center" }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: "0 auto 12px", color: "var(--gold-400)" }} />
              <p style={{ color: "var(--text-secondary)", fontSize: "14px", margin: 0 }}>
                Menelusuri ketergantungan dan silsilah kolom...
              </p>
            </div>
          ) : !columnLineageData ? (
            <div className="card" style={{ padding: "48px", textAlign: "center" }}>
              <GitFork size={32} style={{ margin: "0 auto 12px", color: "var(--text-muted)" }} />
              <p style={{ color: "var(--text-secondary)", fontSize: "15px", fontWeight: 500, margin: "0 0 6px" }}>
                Pilih Tabel untuk Melihat Silsilah Kolom
              </p>
              <p style={{ color: "var(--text-muted)", fontSize: "13px", margin: 0 }}>
                Pilih tabel pada dropdown di atas untuk menganalisis asal-usul rumus, casting, dan transformasi per kolom.
              </p>
            </div>
          ) : (
            <>
              {/* Summary Stats Banner */}
              <div
                className="card"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "16px",
                  padding: "18px 24px",
                  background: "var(--bg-elevated)",
                  borderColor: "rgba(212, 168, 83, 0.2)",
                }}
              >
                <div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase" }}>Tabel Target</span>
                  <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--gold-400)", marginTop: "2px" }}>
                    {columnLineageData.targetTable.layer}.{columnLineageData.targetTable.tableName}
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase" }}>Sumber Asal (Upstream)</span>
                  <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--text-primary)", marginTop: "2px" }}>
                    {columnLineageData.upstreamSource.layer}.{columnLineageData.upstreamSource.table}
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase" }}>Pipeline Pembangkit</span>
                  <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--sage-400)", marginTop: "2px" }}>
                    {columnLineageData.pipeline?.name || "Direct / External"}
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase" }}>Total Kolom</span>
                  <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)", marginTop: "2px" }}>
                    {columnLineageData.summary.totalColumns} kolom
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase" }}>Rumus &amp; Transform</span>
                  <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--amber-400)", marginTop: "2px" }}>
                    {columnLineageData.summary.formulasCount} formula, {columnLineageData.summary.safeCastsCount} casts
                  </div>
                </div>
              </div>

              {/* 2-Pane Column Explorer */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Pane: Columns List (4 cols) */}
                <div
                  className="lg:col-span-4 card"
                  style={{
                    padding: "20px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                    maxHeight: "680px",
                    overflowY: "auto",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <h3 style={{ margin: 0, fontSize: "14px", color: "var(--gold-400)", fontWeight: 600 }}>
                      Daftar Kolom ({columnLineageData.traces.length})
                    </h3>
                  </div>

                  {/* Search filter */}
                  <div style={{ position: "relative" }}>
                    <Search
                      size={14}
                      style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }}
                    />
                    <input
                      type="text"
                      value={columnSearchQuery}
                      onChange={(e) => setColumnSearchQuery(e.target.value)}
                      placeholder="Cari kolom..."
                      className="input text-xs"
                      style={{ paddingLeft: "32px", width: "100%" }}
                    />
                  </div>

                  {/* Columns */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {columnLineageData.traces
                      .filter((t: any) => t.targetColumn.toLowerCase().includes(columnSearchQuery.toLowerCase()))
                      .map((trace: any) => {
                        const isSelected = (selectedColumnName || columnLineageData.traces[0]?.targetColumn) === trace.targetColumn;
                        return (
                          <button
                            key={trace.targetColumn}
                            type="button"
                            onClick={() => setSelectedColumnName(trace.targetColumn)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "10px 12px",
                              borderRadius: "var(--radius-sm)",
                              border: isSelected ? "1px solid var(--gold-400)" : "1px solid var(--border-subtle)",
                              background: isSelected ? "rgba(212, 168, 83, 0.12)" : "var(--bg-surface)",
                              cursor: "pointer",
                              textAlign: "left",
                              transition: "all 0.15s ease",
                            }}
                          >
                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                              <span style={{ fontSize: "13px", fontWeight: isSelected ? 600 : 500, color: isSelected ? "var(--gold-400)" : "var(--text-primary)" }}>
                                {trace.targetColumn}
                              </span>
                              <span style={{ fontSize: "11px", color: "var(--text-muted)", fontFamily: "monospace" }}>
                                {trace.dataType}
                              </span>
                            </div>

                            {/* Badge */}
                            <span
                              style={{
                                fontSize: "10px",
                                padding: "2px 7px",
                                borderRadius: "4px",
                                fontWeight: 600,
                                textTransform: "uppercase",
                                background:
                                  trace.transformationType === "FORMULA"
                                    ? "rgba(212, 168, 83, 0.15)"
                                    : trace.transformationType === "SAFE_CAST"
                                    ? "rgba(94, 178, 127, 0.15)"
                                    : trace.transformationType === "STRING_OP"
                                    ? "rgba(80, 160, 240, 0.15)"
                                    : trace.transformationType === "COALESCE"
                                    ? "rgba(240, 160, 80, 0.15)"
                                    : "rgba(255, 255, 255, 0.05)",
                                color:
                                  trace.transformationType === "FORMULA"
                                    ? "var(--gold-400)"
                                    : trace.transformationType === "SAFE_CAST"
                                    ? "var(--sage-400)"
                                    : trace.transformationType === "STRING_OP"
                                    ? "#60a5fa"
                                    : trace.transformationType === "COALESCE"
                                    ? "#f59e0b"
                                    : "var(--text-muted)",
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
                <div className="lg:col-span-8" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                  {(() => {
                    const activeTrace =
                      columnLineageData.traces.find((t: any) => t.targetColumn === (selectedColumnName || columnLineageData.traces[0]?.targetColumn)) ||
                      columnLineageData.traces[0];

                    if (!activeTrace) return null;

                    return (
                      <div
                        className="card-raised"
                        style={{
                          padding: "28px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "24px",
                          background: "var(--bg-elevated)",
                        }}
                      >
                        {/* Header */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-subtle)", paddingBottom: "16px" }}>
                          <div>
                            <span style={{ fontSize: "11px", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                              Analisis Silsilah Kolom
                            </span>
                            <h2 style={{ margin: "4px 0 0", fontSize: "20px", color: "var(--gold-400)", fontFamily: "monospace" }}>
                              {activeTrace.targetColumn}
                            </h2>
                          </div>
                          <span
                            style={{
                              padding: "4px 12px",
                              borderRadius: "20px",
                              fontSize: "12px",
                              fontWeight: 600,
                              background: "rgba(212, 168, 83, 0.1)",
                              color: "var(--gold-400)",
                              border: "1px solid rgba(212, 168, 83, 0.25)",
                            }}
                          >
                            {activeTrace.transformationType}
                          </span>
                        </div>

                        {/* 3-Tier Visual Flow Canvas */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr auto 1fr", alignItems: "center", gap: "12px" }}>
                          {/* 1. Source Columns Node */}
                          <div
                            className="card"
                            style={{
                              padding: "16px",
                              background: "rgba(184, 92, 58, 0.05)",
                              borderColor: "rgba(184, 92, 58, 0.25)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px",
                            }}
                          >
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--clay-400)", textTransform: "uppercase" }}>
                              1. Kolom Sumber ({activeTrace.sourceLayer})
                            </span>
                            <span style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
                              {activeTrace.sourceTable}
                            </span>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "4px" }}>
                              {activeTrace.sourceColumns.map((sc: string) => (
                                <span
                                  key={sc}
                                  style={{
                                    fontSize: "11px",
                                    fontFamily: "monospace",
                                    padding: "2px 8px",
                                    borderRadius: "4px",
                                    background: "rgba(184, 92, 58, 0.15)",
                                    color: "var(--clay-400)",
                                    border: "1px solid rgba(184, 92, 58, 0.3)",
                                  }}
                                >
                                  {sc}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Arrow 1 */}
                          <div style={{ display: "flex", justifyContent: "center" }}>
                            <ArrowRight size={20} style={{ color: "var(--gold-400)" }} />
                          </div>

                          {/* 2. Transformation Engine Node */}
                          <div
                            className="card"
                            style={{
                              padding: "16px",
                              background: "rgba(212, 168, 83, 0.06)",
                              borderColor: "rgba(212, 168, 83, 0.3)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <Code2 size={15} style={{ color: "var(--gold-400)" }} />
                              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--gold-400)", textTransform: "uppercase" }}>
                                2. Transformasi / Rumus
                              </span>
                            </div>
                            <div
                              style={{
                                padding: "8px 10px",
                                borderRadius: "4px",
                                background: "#0d0d0c",
                                border: "1px solid rgba(212, 168, 83, 0.2)",
                                fontFamily: "monospace",
                                fontSize: "12px",
                                color: "#f3eedf",
                                wordBreak: "break-all",
                              }}
                            >
                              {activeTrace.expression}
                            </div>
                            {activeTrace.pipelineName && (
                              <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                                Pipeline: {activeTrace.pipelineName}
                              </span>
                            )}
                          </div>

                          {/* Arrow 2 */}
                          <div style={{ display: "flex", justifyContent: "center" }}>
                            <ArrowRight size={20} style={{ color: "var(--gold-400)" }} />
                          </div>

                          {/* 3. Target Output Column Node */}
                          <div
                            className="card"
                            style={{
                              padding: "16px",
                              background: "rgba(94, 178, 127, 0.05)",
                              borderColor: "rgba(94, 178, 127, 0.25)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px",
                            }}
                          >
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--sage-400)", textTransform: "uppercase" }}>
                              3. Kolom Akhir ({columnLineageData.targetTable.layer})
                            </span>
                            <span style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
                              {columnLineageData.targetTable.tableName}
                            </span>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
                              <span
                                style={{
                                  fontSize: "12px",
                                  fontFamily: "monospace",
                                  fontWeight: 600,
                                  color: "var(--sage-400)",
                                }}
                              >
                                {activeTrace.targetColumn}
                              </span>
                              <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>
                                ({activeTrace.dataType})
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Plain Language Narrative Explanation */}
                        <div
                          style={{
                            padding: "16px 20px",
                            borderRadius: "var(--radius-md)",
                            background: "rgba(255, 255, 255, 0.02)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: "13px",
                            lineHeight: "1.6",
                            color: "var(--text-secondary)",
                          }}
                        >
                          <span style={{ fontWeight: 600, color: "var(--gold-400)" }}>Penjelasan Alur: </span>
                          {activeTrace.transformationType === "FORMULA" ? (
                            <span>
                              Kolom <strong>{activeTrace.targetColumn}</strong> pada tabel{" "}
                              <strong>{columnLineageData.targetTable.layer}.{columnLineageData.targetTable.tableName}</strong> dihitung secara dinamis melalui formula matematis{" "}
                              <code style={{ color: "var(--gold-400)", background: "#000", padding: "2px 6px", borderRadius: "3px" }}>
                                {activeTrace.expression}
                              </code>{" "}
                              dari kolom input:{" "}
                              <strong>{activeTrace.sourceColumns.join(", ")}</strong> pada sumber{" "}
                              <em>{activeTrace.sourceLayer}.{activeTrace.sourceTable}</em>.
                            </span>
                          ) : activeTrace.transformationType === "SAFE_CAST" ? (
                            <span>
                              Kolom <strong>{activeTrace.targetColumn}</strong> dikonversi tipe datanya secara aman menggunakan aturan{" "}
                              <code style={{ color: "var(--sage-400)", background: "#000", padding: "2px 6px", borderRadius: "3px" }}>
                                {activeTrace.expression}
                              </code>{" "}
                              untuk menjamin integritas data numerik / tanggal di level Lakehouse.
                            </span>
                          ) : activeTrace.transformationType === "STRING_OP" ? (
                            <span>
                              Kolom <strong>{activeTrace.targetColumn}</strong> distandarisasi menggunakan operasi teks{" "}
                              <code style={{ color: "#60a5fa", background: "#000", padding: "2px 6px", borderRadius: "3px" }}>
                                {activeTrace.expression}
                              </code>.
                            </span>
                          ) : (
                            <span>
                              Kolom <strong>{activeTrace.targetColumn}</strong> diteruskan langsung (Direct Pass-Through) dari kolom input tanpa perubahan logika bisnis.
                            </span>
                          )}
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
  );
}
