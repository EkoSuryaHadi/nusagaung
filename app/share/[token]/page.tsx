"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
  AreaChart,
  Area,
} from "recharts";
import { BarChart3, Layers, Lock, ShieldCheck } from "lucide-react";

// Batik Gold 8-color palette
const CHART_COLORS = [
  "#d4a853", // gold-400
  "#8b7355", // earth
  "#5e4b3c", // dark earth
  "#c49b3f", // warm gold
  "#8a9b7a", // sage
  "#c4724f", // terracotta
  "#a0522d", // sienna
  "#b87333", // copper
];

interface WidgetData {
  id: number;
  type: string;
  title: string;
  cfg: any;
  rows: any[];
}

export default function PublicDashboardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [dashboard, setDashboard] = useState<{
    name: string;
    description?: string | null;
    widgets: WidgetData[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    params.then(({ token }) => {
      fetch(`/api/public/dashboards/${token}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.error) {
            setError(true);
            return;
          }
          setDashboard(data);
        })
        .catch(() => setError(true))
        .finally(() => setLoading(false));
    });
  }, [params]);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "var(--bg-root)", color: "var(--text-secondary)" }}
      >
        <div style={{ textAlign: "center" }}>
          <div
            className="skeleton"
            style={{ width: 180, height: 28, margin: "0 auto 12px" }}
          />
          <div
            className="skeleton"
            style={{ width: 120, height: 16, margin: "0 auto" }}
          />
        </div>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-6"
        style={{ background: "var(--bg-root)" }}
      >
        <div
          className="card"
          style={{
            maxWidth: 440,
            width: "100%",
            padding: "40px 32px",
            textAlign: "center",
            borderColor: "rgba(184, 92, 58, 0.3)",
          }}
        >
          <Lock
            size={36}
            style={{ color: "var(--clay-400)", margin: "0 auto 16px" }}
          />
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              color: "var(--clay-400)",
              margin: "0 0 8px 0",
              fontStyle: "italic",
            }}
          >
            Dashboard Tidak Tersedia
          </h2>
          <p
            style={{
              color: "var(--text-muted)",
              fontSize: 14,
              margin: "0 0 20px 0",
              lineHeight: 1.5,
            }}
          >
            Tautan publik ini tidak valid atau akses berbagi telah dicabut oleh pemilik dashboard.
          </p>
          <Link href="/" className="btn btn-secondary" style={{ fontSize: 13 }}>
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen page-enter"
      style={{
        background: "var(--bg-root)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-body)",
      }}
    >
      {/* ── Sticky Public Header ── */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          borderBottom: "1px solid var(--border-subtle)",
          background: "rgba(13, 13, 12, 0.88)",
          backdropFilter: "blur(12px)",
          padding: "16px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 1400,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          {/* Brand & Dashboard Info */}
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "var(--radius-md)",
                background: "var(--gold-dim)",
                border: "1px solid var(--gold-glow)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--gold-400)",
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 700,
                fontStyle: "italic",
              }}
            >
              G
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h1
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 20,
                    fontWeight: 400,
                    color: "var(--gold-400)",
                    margin: 0,
                    lineHeight: 1.2,
                  }}
                >
                  {dashboard.name}
                </h1>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 500,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: "12px",
                    background: "var(--gold-dim)",
                    color: "var(--gold-400)",
                    border: "1px solid var(--gold-glow)",
                  }}
                >
                  Read-Only Public View
                </span>
              </div>
              <p
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  margin: "2px 0 0 0",
                }}
              >
                Dipublikasikan melalui Gaung Nusa Data Lakehouse
              </p>
            </div>
          </div>

          {/* Right badge */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              color: "var(--text-muted)",
            }}
          >
            <ShieldCheck size={15} style={{ color: "var(--sage-400)" }} />
            <span>Tampilan publik terverifikasi</span>
          </div>
        </div>
      </header>

      {/* ── Dashboard Content ── */}
      <main style={{ maxWidth: 1400, margin: "0 auto", padding: "32px 24px 64px" }}>
        {dashboard.description && (
          <p
            style={{
              fontSize: 14,
              color: "var(--text-secondary)",
              maxWidth: 720,
              lineHeight: 1.6,
              marginBottom: 28,
            }}
          >
            {dashboard.description}
          </p>
        )}

        {/* Widgets Grid */}
        <div
          className="stagger"
          style={{
            display: "grid",
            gap: 16,
            gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))",
          }}
        >
          {dashboard.widgets.map((w) => {
            const hasLive = w.rows && w.rows.length > 0;

            return (
              <div
                key={w.id}
                className={w.type === "KPI" ? "card-glow echo-ring" : "card"}
                style={{
                  padding: 0,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  minHeight: w.type === "KPI" ? 140 : 320,
                }}
              >
                {/* Widget Header */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "16px 20px",
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 500,
                      color: "var(--text-primary)",
                    }}
                  >
                    {w.title}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 500,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      background: "var(--bg-elevated)",
                      color: "var(--text-muted)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    {w.type}
                  </span>
                </div>

                {/* Widget Body */}
                <div
                  style={{
                    padding: "20px",
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {/* KPI */}
                  {w.type === "KPI" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        flex: 1,
                      }}
                    >
                      {hasLive ? (
                        <span
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 48,
                            fontWeight: 400,
                            fontStyle: "italic",
                            color: "var(--gold-400)",
                            lineHeight: 1.1,
                          }}
                        >
                          {(() => {
                            const val =
                              w.rows[0][w.cfg.field || w.cfg.xField || w.cfg.kpiField] ??
                              Object.values(w.rows[0])[0];
                            if (val === undefined) return w.rows.length.toLocaleString("id-ID");
                            return typeof val === "number"
                              ? val.toLocaleString("id-ID", {
                                  maximumFractionDigits: 2,
                                })
                              : String(val);
                          })()}
                        </span>
                      ) : (
                        <span style={{ fontSize: 36, color: "var(--text-muted)" }}>—</span>
                      )}
                      <div
                        style={{
                          width: 36,
                          height: 1,
                          background: "var(--gold-dim)",
                          marginTop: 12,
                        }}
                      />
                    </div>
                  )}

                  {/* TABLE */}
                  {w.type === "TABLE" && hasLive && (
                    <div
                      style={{
                        overflowX: "auto",
                        maxHeight: 280,
                        fontSize: 12,
                      }}
                    >
                      <table style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead>
                          <tr
                            style={{
                              background: "var(--bg-elevated)",
                              borderBottom: "1px solid var(--border-subtle)",
                            }}
                          >
                            {Object.keys(w.rows[0]).map((k) => (
                              <th
                                key={k}
                                style={{
                                  padding: "8px 12px",
                                  textAlign: "left",
                                  color: "var(--text-secondary)",
                                  fontWeight: 500,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {k}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {w.rows.slice(0, 50).map((row: any, i: number) => (
                            <tr
                              key={i}
                              style={{
                                borderBottom: "1px solid var(--border-subtle)",
                                background:
                                  i % 2 === 0
                                    ? "var(--bg-surface)"
                                    : "var(--bg-elevated)",
                              }}
                            >
                              {Object.keys(w.rows[0]).map((k) => (
                                <td
                                  key={k}
                                  style={{
                                    padding: "8px 12px",
                                    color: "var(--text-primary)",
                                    whiteSpace: "nowrap",
                                    maxWidth: 220,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {row[k] == null ? "—" : String(row[k])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* TEXT */}
                  {w.type === "TEXT" && (
                    <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                      {w.cfg?.content ? (
                        <div
                          style={{
                            fontSize: 13,
                            lineHeight: 1.65,
                            color: "var(--text-secondary)",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                          }}
                        >
                          {w.cfg.content}
                        </div>
                      ) : (
                        <p style={{ color: "var(--text-muted)", fontSize: 13, fontStyle: "italic", margin: 0 }}>
                          Tidak ada konten teks yang ditulis.
                        </p>
                      )}
                    </div>
                  )}

                  {/* BAR CHART */}
                  {w.type === "BAR" && hasLive && (() => {
                    const seriesKeys = Array.isArray(w.cfg?.yFields) && w.cfg.yFields.length > 0
                      ? w.cfg.yFields
                      : Object.keys(w.rows[0] || {}).filter((k) => k !== "name" && k !== (w.cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <div style={{ flex: 1, minHeight: 260 }}>
                        <ResponsiveContainer width="100%" height={260}>
                          <BarChart
                            data={w.rows}
                            margin={{ top: 10, right: 10, left: -10, bottom: 5 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="var(--border-subtle)"
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{
                                background: "var(--bg-elevated)",
                                border: "1px solid var(--border-default)",
                                borderRadius: "var(--radius-sm)",
                                color: "var(--text-primary)",
                                fontSize: 12,
                              }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Bar
                                  key={key}
                                  dataKey={key}
                                  name={key}
                                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                                  radius={[4, 4, 0, 0]}
                                />
                              ))
                            ) : (
                              <Bar
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                fill={w.cfg.color || CHART_COLORS[0]}
                                radius={[4, 4, 0, 0]}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "var(--text-secondary)", paddingTop: 8 }}
                                iconType="circle"
                              />
                            )}
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    );
                  })()}

                  {/* PIE CHART */}
                  {w.type === "PIE" && hasLive && (
                    <div style={{ flex: 1, minHeight: 260 }}>
                      <ResponsiveContainer width="100%" height={260}>
                        <PieChart>
                          <Pie
                            data={w.rows}
                            dataKey={w.cfg.yField || "value"}
                            nameKey={w.cfg.xField || "name"}
                            cx="50%"
                            cy="50%"
                            innerRadius={50}
                            outerRadius={85}
                            paddingAngle={2}
                          >
                            {w.rows.map((_: any, i: number) => (
                              <Cell
                                key={i}
                                fill={CHART_COLORS[i % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              background: "var(--bg-elevated)",
                              border: "1px solid var(--border-default)",
                              borderRadius: "var(--radius-sm)",
                              color: "var(--text-primary)",
                              fontSize: 12,
                            }}
                          />
                          <Legend
                            wrapperStyle={{
                              fontSize: 11,
                              color: "var(--text-secondary)",
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* LINE CHART */}
                  {w.type === "LINE" && hasLive && (() => {
                    const seriesKeys = Array.isArray(w.cfg?.yFields) && w.cfg.yFields.length > 0
                      ? w.cfg.yFields
                      : Object.keys(w.rows[0] || {}).filter((k) => k !== "name" && k !== (w.cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <div style={{ flex: 1, minHeight: 260 }}>
                        <ResponsiveContainer width="100%" height={260}>
                          <LineChart
                            data={w.rows}
                            margin={{ top: 10, right: 10, left: -10, bottom: 5 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="var(--border-subtle)"
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{
                                background: "var(--bg-elevated)",
                                border: "1px solid var(--border-default)",
                                borderRadius: "var(--radius-sm)",
                                color: "var(--text-primary)",
                                fontSize: 12,
                              }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Line
                                  key={key}
                                  type="monotone"
                                  dataKey={key}
                                  name={key}
                                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                                  strokeWidth={2}
                                  dot={{ r: 3, fill: CHART_COLORS[idx % CHART_COLORS.length] }}
                                  activeDot={{ r: 5 }}
                                />
                              ))
                            ) : (
                              <Line
                                type="monotone"
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                stroke={w.cfg.color || CHART_COLORS[0]}
                                strokeWidth={2}
                                dot={{ r: 3, fill: w.cfg.color || CHART_COLORS[0] }}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "var(--text-secondary)", paddingTop: 8 }}
                                iconType="circle"
                              />
                            )}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    );
                  })()}

                  {/* AREA CHART */}
                  {w.type === "AREA" && hasLive && (() => {
                    const seriesKeys = Array.isArray(w.cfg?.yFields) && w.cfg.yFields.length > 0
                      ? w.cfg.yFields
                      : Object.keys(w.rows[0] || {}).filter((k) => k !== "name" && k !== (w.cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <div style={{ flex: 1, minHeight: 260 }}>
                        <ResponsiveContainer width="100%" height={260}>
                          <AreaChart
                            data={w.rows}
                            margin={{ top: 10, right: 10, left: -10, bottom: 5 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="var(--border-subtle)"
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{
                                background: "var(--bg-elevated)",
                                border: "1px solid var(--border-default)",
                                borderRadius: "var(--radius-sm)",
                                color: "var(--text-primary)",
                                fontSize: 12,
                              }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Area
                                  key={key}
                                  type="monotone"
                                  dataKey={key}
                                  name={key}
                                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                                  fillOpacity={0.15}
                                />
                              ))
                            ) : (
                              <Area
                                type="monotone"
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                stroke={w.cfg.color || CHART_COLORS[0]}
                                fill={w.cfg.color || CHART_COLORS[0]}
                                fillOpacity={0.15}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "var(--text-secondary)", paddingTop: 8 }}
                                iconType="circle"
                              />
                            )}
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    );
                  })()}

                  {!hasLive && w.type !== "KPI" && w.type !== "TEXT" && (
                    <div
                      style={{
                        padding: "36px 16px",
                        textAlign: "center",
                        color: "var(--text-muted)",
                        fontSize: 13,
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      Tidak ada data untuk ditampilkan pada widget ini
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
