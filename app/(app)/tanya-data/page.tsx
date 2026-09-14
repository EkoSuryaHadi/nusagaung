"use client";

import { useState, useEffect } from "react";
import {
  Sparkles,
  Send,
  RefreshCw,
  Copy,
  Check,
  Download,
  Database,
  Table as TableIcon,
  BarChart3,
  Code2,
  Lightbulb,
  ArrowRight,
  TrendingUp,
  Layers,
} from "lucide-react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "@/components/charts";

const CHART_COLORS = ["#D4A853", "#60a5fa", "#34d399", "#fbbf24", "#f87171", "#a78bfa"];

interface QueryResult {
  success: boolean;
  prompt: string;
  sql: string;
  rowCount: number;
  columns: string[];
  data: Record<string, any>[];
  visualization: {
    type: "LINE_CHART" | "BAR_CHART" | "AREA_CHART" | "PIE_CHART" | "KPI_CARD" | "TABLE";
    xKey?: string;
    yKeys: string[];
  };
  narrative: string;
}

export default function TanyaDataPage() {
  const [prompt, setPrompt] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"chart" | "table" | "sql">("chart");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchSuggestions();
  }, []);

  async function fetchSuggestions() {
    try {
      const res = await fetch("/api/tanya-data");
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data.suggestions || []);
      }
    } catch (err) {
      console.error("Failed to load suggestions:", err);
    } finally {
      setCatalogLoading(false);
    }
  }

  async function handleAsk(askPrompt?: string) {
    const text = (askPrompt || prompt).trim();
    if (!text || loading) return;

    if (askPrompt) setPrompt(askPrompt);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/tanya-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal memproses pertanyaan.");
      }

      setResult(data);
      if (data.visualization.type === "TABLE") {
        setActiveTab("table");
      } else {
        setActiveTab("chart");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleCopySql() {
    if (!result?.sql) return;
    navigator.clipboard.writeText(result.sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadCsv() {
    if (!result?.data || result.data.length === 0) return;
    const cols = result.columns;
    const headerRow = cols.join(",");
    const rows = result.data.map((r) =>
      cols.map((col) => JSON.stringify(r[col] ?? "")).join(",")
    );
    const csvContent = "data:text/csv;charset=utf-8," + [headerRow, ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `tanya_data_export_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-10 page-enter" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      {/* ── Page Header ── */}
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Sparkles size={22} style={{ color: "var(--gold-400)" }} />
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
            Tanya Data Studio (AI Copilot)
          </h1>
        </div>
        <p style={{ color: "var(--text-secondary)", fontSize: 15, margin: 0, fontWeight: 300, maxWidth: 720 }}>
          Ajukan pertanyaan analitik dalam bahasa alami. Sistem otomatis menganalisis skema Lakehouse, menyusun query SQL tervalidasi, me-render grafik interaktif, dan menghasilkan ringkasan narasi eksekutif.
        </p>
      </div>

      {/* ── Search Bar & Prompt Input ── */}
      <div className="card-glow" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          style={{ display: "flex", gap: 12, alignItems: "center" }}
        >
          <div style={{ position: "relative", flex: 1 }}>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tanya apa saja tentang data Anda... (contoh: 'Tampilkan tren suhu harian', 'Distribusi status kualitas')"
              className="input-field"
              style={{
                width: "100%",
                padding: "14px 18px",
                fontSize: 15,
                background: "var(--bg-elevated)",
                borderRadius: "var(--radius-md)",
              }}
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="btn-gold"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "14px 24px",
              fontSize: 14,
              opacity: loading || !prompt.trim() ? 0.6 : 1,
              whiteSpace: "nowrap",
            }}
          >
            {loading ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                <span>Menganalisis...</span>
              </>
            ) : (
              <>
                <Sparkles size={16} />
                <span>Tanya Data</span>
              </>
            )}
          </button>
        </form>

        {/* Suggested Quick Prompts */}
        {suggestions.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}>
              <Lightbulb size={13} style={{ color: "var(--gold-400)" }} />
              Rekomendasi:
            </span>
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleAsk(s)}
                disabled={loading}
                style={{
                  fontSize: 12,
                  padding: "4px 12px",
                  borderRadius: "16px",
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "var(--gold-400)";
                  e.currentTarget.style.color = "var(--gold-400)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--border-subtle)";
                  e.currentTarget.style.color = "var(--text-secondary)";
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Error Banner ── */}
      {error && (
        <div
          style={{
            padding: "14px 18px",
            borderRadius: "var(--radius-md)",
            background: "var(--clay-dim)",
            border: "1px solid rgba(184, 92, 58, 0.35)",
            color: "var(--clay-400)",
            fontSize: 14,
          }}
        >
          <strong>Terjadi kendala:</strong> {error}
        </div>
      )}

      {/* ── Loading Skeleton ── */}
      {loading && (
        <div className="card" style={{ padding: "64px 24px", textAlign: "center" }}>
          <RefreshCw size={28} className="animate-spin" style={{ margin: "0 auto 16px", color: "var(--gold-400)" }} />
          <h3 style={{ fontSize: 17, fontWeight: 500, color: "var(--text-primary)", margin: "0 0 6px" }}>
            Menganalisis Kueri & Mengekstrak Data
          </h3>
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Mencocokkan skema Lakehouse, memvalidasi keamanan query SELECT, dan menyusun visualisasi interaktif...
          </p>
        </div>
      )}

      {/* ── Results Area ── */}
      {!loading && result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Top Bar: View Tabs + Actions */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div
              style={{
                display: "inline-flex",
                padding: "3px",
                background: "var(--bg-surface)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                gap: 4,
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab("chart")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 14px",
                  borderRadius: "var(--radius-sm)",
                  fontSize: 13,
                  fontWeight: 500,
                  border: "none",
                  cursor: "pointer",
                  background: activeTab === "chart" ? "var(--gold-dim)" : "transparent",
                  color: activeTab === "chart" ? "var(--gold-400)" : "var(--text-muted)",
                }}
              >
                <BarChart3 size={15} />
                <span>Visualisasi Grafik</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("table")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 14px",
                  borderRadius: "var(--radius-sm)",
                  fontSize: 13,
                  fontWeight: 500,
                  border: "none",
                  cursor: "pointer",
                  background: activeTab === "table" ? "var(--gold-dim)" : "transparent",
                  color: activeTab === "table" ? "var(--gold-400)" : "var(--text-muted)",
                }}
              >
                <TableIcon size={15} />
                <span>Tabel Data ({result.rowCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("sql")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 14px",
                  borderRadius: "var(--radius-sm)",
                  fontSize: 13,
                  fontWeight: 500,
                  border: "none",
                  cursor: "pointer",
                  background: activeTab === "sql" ? "var(--gold-dim)" : "transparent",
                  color: activeTab === "sql" ? "var(--gold-400)" : "var(--text-muted)",
                }}
              >
                <Code2 size={15} />
                <span>Query SQL</span>
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="btn-ghost"
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", fontSize: 12 }}
              >
                <Download size={13} />
                <span>Unduh CSV</span>
              </button>
            </div>
          </div>

          {/* ── TAB 1: VISUALISASI GRAFIK ── */}
          {activeTab === "chart" && (
            <div className="card-raised" style={{ padding: "28px" }}>
              <div style={{ marginBottom: 20, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <h3 style={{ fontFamily: "var(--font-display)", fontSize: 18, color: "var(--text-primary)", margin: 0 }}>
                    {result.prompt || "Visualisasi Data"}
                  </h3>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Rekomendasi model: {result.visualization.type.replace(/_/g, " ")} ({result.rowCount} data points)
                  </span>
                </div>
              </div>

              {/* KPI CARD */}
              {result.visualization.type === "KPI_CARD" && (
                <div style={{ padding: "40px 20px", textAlign: "center" }}>
                  <div style={{ fontSize: 13, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                    {result.visualization.yKeys[0]?.replace(/_/g, " ")}
                  </div>
                  <div style={{ fontSize: 48, fontWeight: 600, color: "var(--gold-400)" }}>
                    {result.data[0]?.[result.visualization.yKeys[0]] ?? "—"}
                  </div>
                </div>
              )}

              {/* LINE CHART */}
              {result.visualization.type === "LINE_CHART" && (
                <div style={{ width: "100%", height: 380 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.data} margin={{ top: 10, right: 30, left: 10, bottom: 25 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey={result.visualization.xKey} stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <YAxis stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <Tooltip
                        contentStyle={{
                          background: "#1a1917",
                          border: "1px solid rgba(212,168,83,0.3)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Line
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stroke={CHART_COLORS[i % CHART_COLORS.length]}
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: CHART_COLORS[i % CHART_COLORS.length] }}
                          activeDot={{ r: 7 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* BAR CHART */}
              {result.visualization.type === "BAR_CHART" && (
                <div style={{ width: "100%", height: 380 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={result.data} margin={{ top: 10, right: 30, left: 10, bottom: 25 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey={result.visualization.xKey} stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <YAxis stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <Tooltip
                        contentStyle={{
                          background: "#1a1917",
                          border: "1px solid rgba(212,168,83,0.3)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          fill={CHART_COLORS[i % CHART_COLORS.length]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* AREA CHART */}
              {result.visualization.type === "AREA_CHART" && (
                <div style={{ width: "100%", height: 380 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.data} margin={{ top: 10, right: 30, left: 10, bottom: 25 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey={result.visualization.xKey} stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <YAxis stroke="var(--text-muted)" fontSize={11} tickMargin={8} />
                      <Tooltip
                        contentStyle={{
                          background: "#1a1917",
                          border: "1px solid rgba(212,168,83,0.3)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Area
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stroke={CHART_COLORS[i % CHART_COLORS.length]}
                          fill={CHART_COLORS[i % CHART_COLORS.length]}
                          fillOpacity={0.25}
                        />
                      ))}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* PIE CHART */}
              {result.visualization.type === "PIE_CHART" && (
                <div style={{ width: "100%", height: 380 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip
                        contentStyle={{
                          background: "#1a1917",
                          border: "1px solid rgba(212,168,83,0.3)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend />
                      <Pie
                        data={result.data}
                        dataKey={result.visualization.yKeys[0]}
                        nameKey={result.visualization.xKey}
                        cx="50%"
                        cy="50%"
                        outerRadius={120}
                        innerRadius={50}
                        paddingAngle={3}
                        label={({ name, percent }: any) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      >
                        {result.data.map((_entry, index) => (
                          <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Fallback Table when chart is not suitable */}
              {result.visualization.type === "TABLE" && (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>
                  Data lebih optimal disajikan dalam format tabel. Buka tab <strong>Tabel Data</strong> untuk melihat rincian kolom.
                </div>
              )}
            </div>
          )}

          {/* ── TAB 2: TABEL DATA ── */}
          {activeTab === "table" && (
            <div className="card-raised" style={{ padding: "20px", overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-default)" }}>
                    {result.columns.map((col) => (
                      <th
                        key={col}
                        style={{
                          padding: "10px 14px",
                          color: "var(--gold-400)",
                          fontWeight: 500,
                          fontSize: 12,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        background: rIdx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)",
                      }}
                    >
                      {result.columns.map((col) => (
                        <td
                          key={col}
                          style={{
                            padding: "10px 14px",
                            color: "var(--text-secondary)",
                            whiteSpace: "nowrap",
                            fontFamily: typeof row[col] === "number" ? "monospace" : "inherit",
                          }}
                        >
                          {row[col] !== null && row[col] !== undefined ? String(row[col]) : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ── TAB 3: QUERY SQL ── */}
          {activeTab === "sql" && (
            <div className="card-raised" style={{ padding: "24px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "3px 10px",
                    borderRadius: "12px",
                    background: "rgba(110, 156, 110, 0.15)",
                    color: "var(--sage-400)",
                  }}
                >
                  🛡️ Query Guard: Read-Only SELECT
                </span>

                <button
                  type="button"
                  onClick={handleCopySql}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    background: "transparent",
                    border: "none",
                    color: "var(--gold-400)",
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? "Tersalin!" : "Salin SQL"}</span>
                </button>
              </div>

              <pre
                style={{
                  background: "#0d0d0c",
                  padding: "16px 20px",
                  borderRadius: "var(--radius-sm)",
                  fontFamily: "monospace",
                  fontSize: 13,
                  color: "var(--gold-400)",
                  overflowX: "auto",
                  border: "1px solid var(--border-subtle)",
                  margin: 0,
                  whiteSpace: "pre-wrap",
                }}
              >
                <code>{result.sql}</code>
              </pre>
            </div>
          )}

          {/* ── NARRATIVE EXECUTIVE INSIGHT ── */}
          {result.narrative && (
            <div
              style={{
                padding: "18px 22px",
                borderRadius: "var(--radius-md)",
                background: "var(--gold-dim)",
                border: "1px solid rgba(212, 168, 83, 0.25)",
                display: "flex",
                alignItems: "flex-start",
                gap: 14,
              }}
            >
              <Lightbulb size={20} style={{ color: "var(--gold-400)", flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--gold-400)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                  Ringkasan Insight Analitik
                </div>
                <div
                  style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.6 }}
                  dangerouslySetInnerHTML={{
                    __html: result.narrative.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>"),
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
