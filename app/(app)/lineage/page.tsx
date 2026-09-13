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

      {/* ── Main Grid ── */}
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
    </div>
  );
}
