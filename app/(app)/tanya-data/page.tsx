"use client";

import { useState, useEffect, useRef } from "react";
import { TANYA_DATA_EVENT, takeTanyaDataQuestion } from "@/lib/tanya-data-handoff";
import {
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Download,
  Table as TableIcon,
  BarChart3,
  Code2,
  Lightbulb,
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
  GAUNG_CHART_COLORS,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";
import { escapeHtml } from "@/lib/chat-markdown";
import PageHeader from "@/components/ui/PageHeader";
import { Table as AntTable } from "antd";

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
  generatedBy?: "ai" | "rules";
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

  // Pertanyaan yang dibawa dari Gaung AI langsung dijalankan.
  const askRef = useRef<(question: string) => void>(() => {});
  useEffect(() => {
    askRef.current = handleAsk;
  });
  useEffect(() => {
    const run = () => {
      const question = takeTanyaDataQuestion();
      if (question) askRef.current(question);
    };
    run();
    window.addEventListener(TANYA_DATA_EVENT, run);
    return () => window.removeEventListener(TANYA_DATA_EVENT, run);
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
    <div
      className="page-enter flex flex-col gap-5"
    >
      <PageHeader
        title="Tanya Data"
        description="Tulis pertanyaan dengan bahasa sehari-hari. Anda akan mendapat grafik, tabel, ringkasan, dan query SQL yang dipakai."
      />

      {/* ── Search Bar & Prompt Input ── */}
      <div
        className="bg-[#FFFFFF] border border-(--border-subtle) rounded-xl shadow-xs"
        style={{ padding: "22px 24px", display: "flex", flexDirection: "column", gap: 16 }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}
        >
          <div style={{ position: "relative", flex: "1 1 260px" }}>
            <input aria-label="Pertanyaan tentang data"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Contoh: tampilkan tren produksi harian"
              className="input focus:border-(--emerald-700)"
              style={{
                width: "100%",
                padding: "13px 18px",
                fontSize: 15,
                background: "#FFFFFF",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
                borderRadius: "var(--radius-md)",
              }}
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="btn btn-primary"
            style={{
              display: "flex",
              alignItems: "center",
              flexGrow: 0,
              gap: 8,
              padding: "13px 24px",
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
        {!catalogLoading && suggestions.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}>
              <Lightbulb size={13} style={{ color: "var(--gold-700)" }} />
              Rekomendasi:
            </span>
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleAsk(s)}
                disabled={loading}
                className="bg-(--bg-sidebar) hover:bg-(--emerald-tint) text-(--text-primary) border border-(--border-subtle) hover:border-(--emerald-border) transition-colors cursor-pointer"
                style={{
                  fontSize: 12,
                  padding: "5px 12px",
                  borderRadius: "16px",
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
            background: "var(--danger-tint)",
            border: "1px solid var(--danger-border)",
            color: "var(--danger-700)",
            fontSize: 14,
          }}
        >
          <strong>Terjadi kendala:</strong> {error}
        </div>
      )}

      {/* ── Loading Skeleton ── */}
      {loading && (
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid var(--border-subtle)",
            borderRadius: 12,
            padding: "64px 24px",
            textAlign: "center",
          }}
        >
          <RefreshCw size={28} className="animate-spin" style={{ margin: "0 auto 16px", color: "var(--emerald-700)" }} />
          <h3 style={{ fontSize: 17, fontWeight: 500, color: "var(--text-primary)", margin: "0 0 6px" }}>
            Menyiapkan jawaban
          </h3>
          <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>
            Mencari tabel yang sesuai, menjalankan query, lalu membuat grafiknya.
          </p>
        </div>
      )}

      {/* ── Results Area ── */}
      {!loading && result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {result.generatedBy === "rules" && (
            <div
              role="status"
              className="rounded-lg border border-(--border-default) bg-(--bg-sidebar) px-4 py-3 text-sm text-(--text-primary)"
            >
              <strong>AI sedang tidak tersedia.</strong> Query ini dibuat dengan aturan sederhana dan
              mungkin tidak menjawab pertanyaan Anda. Periksa tab Query SQL sebelum memakai hasilnya.
            </div>
          )}
          {/* ── NARRATIVE EXECUTIVE INSIGHT ── */}
          {result.narrative && (
            <div
              className="bg-(--emerald-tint)/60 border-l-4 border-(--emerald-700) text-(--text-primary)"
              style={{
                padding: "18px 22px",
                borderRadius: "0 var(--radius-md) var(--radius-md) 0",
                borderTop: "1px solid var(--emerald-border)",
                borderRight: "1px solid var(--emerald-border)",
                borderBottom: "1px solid var(--emerald-border)",
                display: "flex",
                alignItems: "flex-start",
                gap: 14,
              }}
            >
              <Lightbulb size={20} style={{ color: "var(--emerald-700)", flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--emerald-700)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                  Ringkasan
                </div>
                <div
                  style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.6 }}
                  dangerouslySetInnerHTML={{
                    __html: escapeHtml(result.narrative).replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>"),
                  }}
                />
              </div>
            </div>
          )}

          {/* Top Bar: View Tabs + Actions */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div
              style={{
                display: "inline-flex",
                padding: "3px",
                background: "var(--bg-sidebar)",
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
                  background: activeTab === "chart" ? "#FFFFFF" : "transparent",
                  color: activeTab === "chart" ? "var(--emerald-700)" : "var(--text-secondary)",
                  boxShadow: activeTab === "chart" ? "0 1px 2px rgba(28, 27, 24, 0.06)" : "none",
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
                  background: activeTab === "table" ? "#FFFFFF" : "transparent",
                  color: activeTab === "table" ? "var(--emerald-700)" : "var(--text-secondary)",
                  boxShadow: activeTab === "table" ? "0 1px 2px rgba(28, 27, 24, 0.06)" : "none",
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
                  background: activeTab === "sql" ? "#FFFFFF" : "transparent",
                  color: activeTab === "sql" ? "var(--emerald-700)" : "var(--text-secondary)",
                  boxShadow: activeTab === "sql" ? "0 1px 2px rgba(28, 27, 24, 0.06)" : "none",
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
                className="btn btn-secondary"
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", fontSize: 12 }}
              >
                <Download size={13} />
                <span>Unduh CSV</span>
              </button>
            </div>
          </div>

          {/* ── TAB 1: VISUALISASI GRAFIK ── */}
          {activeTab === "chart" && (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                boxShadow: "var(--shadow-card)",
                padding: "28px",
              }}
            >
              <div style={{ marginBottom: 20, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--text-primary)", margin: 0 }}>
                    {result.prompt || "Visualisasi Data"}
                  </h3>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {result.rowCount.toLocaleString("id-ID")} baris data
                  </span>
                </div>
              </div>

              {/* KPI CARD */}
              {result.visualization.type === "KPI_CARD" && (
                <div style={{ padding: "40px 20px", textAlign: "center" }}>
                  <div style={{ fontSize: 13, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                    {result.visualization.yKeys[0]?.replace(/_/g, " ")}
                  </div>
                  <div style={{ fontSize: 48, fontWeight: 600, color: "var(--emerald-700)" }}>
                    {result.data[0]?.[result.visualization.yKeys[0]] ?? "—"}
                  </div>
                </div>
              )}

              {/* LINE CHART */}
              {result.visualization.type === "LINE_CHART" && (
                <div style={{ width: "100%", height: 380 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.data} margin={{ top: 10, right: 30, left: 10, bottom: 25 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                      <XAxis dataKey={result.visualization.xKey} tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <YAxis tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Line
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stroke={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]}
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length] }}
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
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                      <XAxis dataKey={result.visualization.xKey} tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <YAxis tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          fill={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]}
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
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                      <XAxis dataKey={result.visualization.xKey} tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <YAxis tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} tickMargin={8} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      {result.visualization.yKeys.map((key, i) => (
                        <Area
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stroke={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]}
                          fill={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]}
                          fillOpacity={0.18}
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
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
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
                          <Cell key={`cell-${index}`} fill={GAUNG_CHART_COLORS[index % GAUNG_CHART_COLORS.length]} />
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
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                boxShadow: "var(--shadow-card)",
                padding: "16px",
                overflowX: "auto",
              }}
            >
              <AntTable
                dataSource={result.data.map((row, idx) => ({ ...row, _rowKey: idx }))}
                columns={result.columns.map((col) => ({
                  title: col,
                  dataIndex: col,
                  key: col,
                  sorter: (a: any, b: any) => {
                    if (typeof a[col] === "number" && typeof b[col] === "number") {
                      return a[col] - b[col];
                    }
                    return String(a[col] || "").localeCompare(String(b[col] || ""));
                  },
                  render: (val: any) => (
                    <span style={{ fontFamily: typeof val === "number" ? "var(--font-mono)" : "inherit", color: "var(--text-primary)" }}>
                      {val !== null && val !== undefined ? String(val) : "—"}
                    </span>
                  ),
                }))}
                rowKey="_rowKey"
                pagination={{ pageSize: 10, showSizeChanger: true }}
                size="middle"
              />
            </div>
          )}

          {/* ── TAB 3: QUERY SQL ── */}
          {activeTab === "sql" && (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                boxShadow: "var(--shadow-card)",
                padding: "24px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "3px 10px",
                    borderRadius: "12px",
                    background: "var(--emerald-tint)",
                    color: "var(--emerald-700)",
                    border: "1px solid var(--emerald-border)",
                  }}
                >
                  Query Guard: Read-Only SELECT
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
                    color: "var(--emerald-700)",
                    fontWeight: 500,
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
                  background: "var(--bg-sidebar)",
                  padding: "16px 20px",
                  borderRadius: "var(--radius-sm)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 13,
                  color: "var(--text-primary)",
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

        </div>
      )}
    </div>
  );
}
