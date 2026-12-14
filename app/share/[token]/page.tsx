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
import { Lock, ShieldCheck } from "lucide-react";
import {
  GAUNG_CHART_COLORS,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";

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
        style={{ background: "#FAF8F5", color: "#57534A" }}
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
        style={{ background: "#FAF8F5" }}
      >
        <div
          className="card"
          style={{
            maxWidth: 440,
            width: "100%",
            padding: "40px 32px",
            textAlign: "center",
            background: "#FFFFFF",
            borderColor: "#FECDCA",
          }}
        >
          <Lock
            size={36}
            style={{ color: "#B42318", margin: "0 auto 16px" }}
          />
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              color: "#B42318",
              margin: "0 0 8px 0",
              fontStyle: "italic",
            }}
          >
            Dashboard Tidak Tersedia
          </h2>
          <p
            style={{
              color: "#6E685C",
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
        background: "#FAF8F5",
        color: "#1C1B18",
        fontFamily: "var(--font-body)",
      }}
    >
      {/* ── Sticky Public Header ── */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          borderBottom: "1px solid #EAE5DA",
          background: "rgba(250, 248, 245, 0.92)",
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
                background: "#E6F2EE",
                border: "1px solid #BCE3D6",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#0D5C46",
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 700,
                fontStyle: "italic",
              }}
            >
              G
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h1
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 20,
                    fontWeight: 500,
                    color: "#1C1B18",
                    margin: 0,
                    lineHeight: 1.2,
                  }}
                >
                  {dashboard.name}
                </h1>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: "12px",
                    background: "#E6F2EE",
                    color: "#0D5C46",
                    border: "1px solid #BCE3D6",
                  }}
                >
                  Read-Only Public View
                </span>
              </div>
              <p
                style={{
                  fontSize: 12,
                  color: "#6E685C",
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
              color: "#57534A",
            }}
          >
            <ShieldCheck size={15} style={{ color: "#0D5C46" }} />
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
              color: "#57534A",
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
                className={w.type === "KPI" ? "card-glow" : "card"}
                style={{
                  padding: 0,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  background: "#FFFFFF",
                  border: "1px solid #EAE5DA",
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
                    borderBottom: "1px solid #EAE5DA",
                  }}
                >
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 500,
                      color: "#1C1B18",
                    }}
                  >
                    {w.title}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      background: "#F4F0E8",
                      color: "#6E685C",
                      border: "1px solid #EAE5DA",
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
                            color: "#0D5C46",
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
                        <span style={{ fontSize: 36, color: "#6E685C" }}>—</span>
                      )}
                      <div
                        style={{
                          width: 36,
                          height: 2,
                          background: "#BCE3D6",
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
                              background: "#F4F0E8",
                              borderBottom: "1px solid #EAE5DA",
                            }}
                          >
                            {Object.keys(w.rows[0]).map((k) => (
                              <th
                                key={k}
                                style={{
                                  padding: "8px 12px",
                                  textAlign: "left",
                                  color: "#57534A",
                                  fontWeight: 600,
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
                                borderBottom: "1px solid #EAE5DA",
                                background: i % 2 === 0 ? "#FFFFFF" : "#FAF8F5",
                              }}
                            >
                              {Object.keys(w.rows[0]).map((k) => (
                                <td
                                  key={k}
                                  style={{
                                    padding: "8px 12px",
                                    color: "#1C1B18",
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
                            color: "#57534A",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                          }}
                        >
                          {w.cfg.content}
                        </div>
                      ) : (
                        <p style={{ color: "#6E685C", fontSize: 13, fontStyle: "italic", margin: 0 }}>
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
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Bar
                                  key={key}
                                  dataKey={key}
                                  name={key}
                                  fill={GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length]}
                                  radius={[4, 4, 0, 0]}
                                />
                              ))
                            ) : (
                              <Bar
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                fill={w.cfg.color || GAUNG_CHART_COLORS[0]}
                                radius={[4, 4, 0, 0]}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "#57534A", paddingTop: 8 }}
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
                                fill={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                          />
                          <Legend
                            wrapperStyle={{
                              fontSize: 11,
                              color: "#57534A",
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
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Line
                                  key={key}
                                  type="monotone"
                                  dataKey={key}
                                  name={key}
                                  stroke={GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length]}
                                  strokeWidth={2}
                                  dot={{ r: 3, fill: GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length] }}
                                  activeDot={{ r: 5 }}
                                />
                              ))
                            ) : (
                              <Line
                                type="monotone"
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                stroke={w.cfg.color || GAUNG_CHART_COLORS[0]}
                                strokeWidth={2}
                                dot={{ r: 3, fill: w.cfg.color || GAUNG_CHART_COLORS[0] }}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "#57534A", paddingTop: 8 }}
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
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey={w.cfg.xField || "name"}
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <YAxis
                              tick={{ ...CHART_AXIS_TICK, fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
                            />
                            {isMulti ? (
                              seriesKeys.map((key: string, idx: number) => (
                                <Area
                                  key={key}
                                  type="monotone"
                                  dataKey={key}
                                  name={key}
                                  stroke={GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length]}
                                  fill={GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length]}
                                  fillOpacity={0.15}
                                />
                              ))
                            ) : (
                              <Area
                                type="monotone"
                                dataKey={w.cfg.yField || seriesKeys[0] || "value"}
                                stroke={w.cfg.color || GAUNG_CHART_COLORS[0]}
                                fill={w.cfg.color || GAUNG_CHART_COLORS[0]}
                                fillOpacity={0.15}
                              />
                            )}
                            {isMulti && (
                              <Legend
                                wrapperStyle={{ fontSize: 11, color: "#57534A", paddingTop: 8 }}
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
                        color: "#6E685C",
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
