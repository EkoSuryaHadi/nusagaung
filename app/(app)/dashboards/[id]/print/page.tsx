"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { authFetch, clearAuth } from "@/lib/auth-client";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
  LineChart, Line,
  AreaChart, Area,
  GAUNG_CHART_COLORS,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";

interface Widget {
  id: number;
  type: string;
  title: string;
  config: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

interface Dashboard {
  id: number;
  name: string;
  description: string | null;
  widgets: Widget[];
}

export default function PrintDashboardPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [widgetData, setWidgetData] = useState<Record<number, { rows: any[]; sql: string }>>({});

  useEffect(() => {
    authFetch("/api/dashboards/" + params.id)
      .then((r) => {
        if (r.status === 401) {
          clearAuth();
          router.push("/login");
          return;
        }
        return r.json();
      })
      .then((d: Dashboard) => {
        setDashboard(d);
        loadWidgetData(d);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [params.id]);

  async function loadWidgetData(d: Dashboard) {
    const data: Record<number, { rows: any[]; sql: string }> = {};

    for (const w of d.widgets) {
      const cfg = parseConfig(w.config);
      if (cfg.layer && cfg.table) {
        try {
          let query = cfg.query || null;
          if (!query && w.type === "KPI" && cfg.field) {
            const qLayer = `"${cfg.layer.toLowerCase()}"`;
            const qTable = `"${cfg.table}"`;
            if (cfg.field === "COUNT(*)") {
              query = `SELECT COUNT(*) as "COUNT(*)" FROM ${qLayer}.${qTable}`;
            } else if (cfg.yField) {
              const agg = (cfg.yField || "SUM").toUpperCase();
              const validAggs = ["SUM", "AVG", "MIN", "MAX", "COUNT"];
              const fn = validAggs.includes(agg) ? agg : "SUM";
              query = `SELECT ${fn}("${cfg.field}") as "${cfg.field}" FROM ${qLayer}.${qTable}`;
            }
          }

          const res = await authFetch("/api/dashboards/" + d.id + "/data", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              layer: cfg.layer,
              table: cfg.table,
              query: query,
            }),
          });
          if (res.ok) {
            const result = await res.json();
            if (result.rows) {
              data[w.id] = { rows: result.rows, sql: result.sql };
            }
          }
        } catch {}
      }
    }
    setWidgetData(data);
  }

  const parseConfig = (c: string) => {
    try {
      const raw = JSON.parse(c);
      if (raw.dataSource && !raw.layer) {
        const [layer, ...rest] = raw.dataSource.split("/");
        raw.layer = (layer || "").toLowerCase();
        raw.table = rest.join("/") || "";
      }
      if (raw.xField && !raw.field) raw.field = raw.xField;
      if (!raw.label && raw.field) raw.label = raw.field.replace(/_/g, " ");
      if (!raw.value && raw.field) raw.value = raw.field;
      return raw;
    } catch { return {}; }
  };

  // Auto-trigger print once data is loaded
  useEffect(() => {
    if (!loading && dashboard) {
      // Small delay to allow charts to render
      const timer = setTimeout(() => window.print(), 1500);
      return () => clearTimeout(timer);
    }
  }, [loading, dashboard]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white p-8 text-center text-[#57534A]">
        Loading dashboard for printing...
      </div>
    );
  }
  if (error || !dashboard) {
    return (
      <div className="min-h-screen bg-white p-8 text-center text-[#B42318]">
        {error || "Not found"}
      </div>
    );
  }

  return (
    <div
      className="min-h-screen p-8 print-preview"
      style={{ maxWidth: "100%", background: "#FFFFFF", color: "#1C1B18" }}
    >
      <style>{`
        @media print {
          @page { margin: 1cm; size: A4 landscape; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #FFFFFF !important; }
          .print-preview { background: #FFFFFF !important; color: #1C1B18 !important; }
          .recharts-text { fill: #57534A !important; }
          .recharts-cartesian-grid line { stroke: #EAE5DA !important; }
          .recharts-tooltip-wrapper { display: none !important; }
        }
      `}</style>

      <div className="border-b border-[#EAE5DA] pb-4 mb-6">
        <h1
          className="text-2xl font-medium text-[#1C1B18] mb-1"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {dashboard.name}
        </h1>
        {dashboard.description && (
          <p className="text-sm text-[#57534A] m-0">{dashboard.description}</p>
        )}
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(350px, 1fr))" }}>
        {dashboard.widgets.map((w) => {
          const cfg = parseConfig(w.config);
          const liveData = widgetData[w.id];
          const hasLive = liveData && liveData.rows && liveData.rows.length > 0;

          return (
            <div
              key={w.id}
              className="border border-[#EAE5DA] rounded-xl p-4 bg-white flex flex-col"
              style={{ breakInside: "avoid" }}
            >
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#EAE5DA]">
                <h3 className="text-sm font-semibold text-[#1C1B18] m-0">{w.title}</h3>
                <span className="text-[10px] font-mono uppercase text-[#6E685C] bg-[#F4F0E8] border border-[#EAE5DA] px-2 py-0.5 rounded">
                  {w.type}
                </span>
              </div>

              {w.type === "KPI" && (
                <div className="flex flex-col items-center py-4 flex-1">
                  {hasLive ? (
                    <>
                      <span
                        className="text-4xl font-semibold text-[#0D5C46] tabular-nums"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {(() => {
                          const val = liveData.rows[0][cfg.field];
                          if (val === undefined || val === null) return liveData.rows.length;
                          if (typeof val === "number") {
                            return Number.isInteger(val)
                              ? val.toLocaleString("en-US")
                              : val.toLocaleString("en-US", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                });
                          }
                          return val;
                        })()}
                      </span>
                      <span className="text-xs text-[#6E685C] mt-1">
                        {cfg.label || "from " + cfg.table}
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className="text-3xl font-semibold text-[#0D5C46]"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {cfg.value || "--"}
                      </span>
                      <span className="text-xs text-[#6E685C] mt-1">{cfg.label || ""}</span>
                    </>
                  )}
                </div>
              )}

              {w.type === "TABLE" && (
                <div className="overflow-auto max-h-64 text-xs">
                  {hasLive ? (
                    <table className="w-full text-[#1C1B18] border-collapse">
                      <thead>
                        <tr className="bg-[#F4F0E8] border-b border-[#EAE5DA]">
                          {Object.keys(liveData.rows[0]).map((k) => (
                            <th key={k} className="px-2 py-1.5 text-left text-[#57534A] font-semibold">
                              {k}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {liveData.rows.slice(0, 50).map((row, i) => (
                          <tr
                            key={i}
                            className="border-b border-[#EAE5DA]"
                            style={{ background: i % 2 === 0 ? "#FFFFFF" : "#FAF8F5" }}
                          >
                            {Object.keys(liveData.rows[0]).map((k) => (
                              <td key={k} className="px-2 py-1.5 whitespace-nowrap">
                                {String(row[k] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : cfg.rows ? (
                    <table className="w-full text-[#1C1B18] border-collapse">
                      <thead>
                        <tr className="bg-[#F4F0E8] border-b border-[#EAE5DA]">
                          {(Object.keys(cfg.rows[0] || {}) as string[]).map((c) => (
                            <th key={c} className="px-2 py-1 text-left text-[#57534A] font-semibold">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {cfg.rows.map((row: any, i: number) => (
                          <tr
                            key={i}
                            className="border-b border-[#EAE5DA]"
                            style={{ background: i % 2 === 0 ? "#FFFFFF" : "#FAF8F5" }}
                          >
                            {(Object.keys(cfg.rows[0] || {}) as string[]).map((c) => (
                              <td key={c} className="px-2 py-1">
                                {row[c]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="flex items-center justify-center h-16 text-[#6E685C]">
                      No data source
                    </div>
                  )}
                </div>
              )}

              {w.type === "TEXT" && (
                <p className="text-sm text-[#57534A] whitespace-pre-wrap leading-relaxed m-0">
                  {cfg.content || ""}
                </p>
              )}

              {w.type === "BAR" && (
                <div className="flex-1 min-h-0">
                  {hasLive ? (() => {
                    const seriesKeys = Array.isArray(cfg.yFields) && cfg.yFields.length > 0
                      ? cfg.yFields
                      : Object.keys(liveData.rows[0] || {}).filter((k) => k !== "name" && k !== (cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={liveData.rows} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                          <XAxis dataKey={cfg.xField || "name"} tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <YAxis tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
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
                              dataKey={cfg.yField || seriesKeys[0] || "value"}
                              fill={cfg.color || GAUNG_CHART_COLORS[0]}
                              radius={[4, 4, 0, 0]}
                            />
                          )}
                          {isMulti && <Legend wrapperStyle={{ fontSize: 11, color: "#57534A" }} />}
                        </BarChart>
                      </ResponsiveContainer>
                    );
                  })() : (
                    <div className="flex items-center justify-center h-48 text-[#6E685C] text-xs font-mono">
                      Tidak ada data grafik batang
                    </div>
                  )}
                </div>
              )}

              {w.type === "PIE" && (
                <div className="flex-1 min-h-0">
                  {hasLive ? (
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={liveData.rows}
                          dataKey={cfg.yField || "value"}
                          nameKey={cfg.xField || "name"}
                          cx="50%"
                          cy="50%"
                          outerRadius={90}
                          label={({ name, percent }: any) => `${name?.slice(0, 12)} ${(percent * 100).toFixed(0)}%`}
                          labelLine={false}
                        >
                          {liveData.rows.map((_: any, i: number) => (
                            <Cell key={i} fill={GAUNG_CHART_COLORS[i % GAUNG_CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: 11, color: "#57534A" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex items-center justify-center h-48 text-[#6E685C] text-xs font-mono">
                      Tidak ada data grafik pai
                    </div>
                  )}
                </div>
              )}

              {w.type === "LINE" && (
                <div className="flex-1 min-h-0">
                  {hasLive ? (() => {
                    const seriesKeys = Array.isArray(cfg.yFields) && cfg.yFields.length > 0
                      ? cfg.yFields
                      : Object.keys(liveData.rows[0] || {}).filter((k) => k !== "name" && k !== (cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <ResponsiveContainer width="100%" height={280}>
                        <LineChart data={liveData.rows} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                          <XAxis dataKey={cfg.xField || "name"} tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <YAxis tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                          {isMulti ? (
                            seriesKeys.map((key: string, idx: number) => (
                              <Line
                                key={key}
                                type="monotone"
                                dataKey={key}
                                name={key}
                                stroke={GAUNG_CHART_COLORS[idx % GAUNG_CHART_COLORS.length]}
                                strokeWidth={2}
                                dot={{ r: 3 }}
                              />
                            ))
                          ) : (
                            <Line
                              type="monotone"
                              dataKey={cfg.yField || seriesKeys[0] || "value"}
                              stroke={cfg.color || GAUNG_CHART_COLORS[0]}
                              strokeWidth={2}
                              dot={{ r: 3 }}
                            />
                          )}
                          {isMulti && <Legend wrapperStyle={{ fontSize: 11, color: "#57534A" }} />}
                        </LineChart>
                      </ResponsiveContainer>
                    );
                  })() : (
                    <div className="flex items-center justify-center h-48 text-[#6E685C] text-xs font-mono">
                      Tidak ada data grafik garis
                    </div>
                  )}
                </div>
              )}

              {w.type === "AREA" && (
                <div className="flex-1 min-h-0">
                  {hasLive ? (() => {
                    const seriesKeys = Array.isArray(cfg.yFields) && cfg.yFields.length > 0
                      ? cfg.yFields
                      : Object.keys(liveData.rows[0] || {}).filter((k) => k !== "name" && k !== (cfg.xField || "name"));
                    const isMulti = seriesKeys.length > 1;
                    return (
                      <ResponsiveContainer width="100%" height={280}>
                        <AreaChart data={liveData.rows} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
                          <XAxis dataKey={cfg.xField || "name"} tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <YAxis tick={{ ...CHART_AXIS_TICK, fontSize: 11 }} />
                          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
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
                              dataKey={cfg.yField || seriesKeys[0] || "value"}
                              stroke={cfg.color || GAUNG_CHART_COLORS[0]}
                              fill={cfg.color || GAUNG_CHART_COLORS[0]}
                              fillOpacity={0.15}
                            />
                          )}
                          {isMulti && <Legend wrapperStyle={{ fontSize: 11, color: "#57534A" }} />}
                        </AreaChart>
                      </ResponsiveContainer>
                    );
                  })() : (
                    <div className="flex items-center justify-center h-48 text-[#6E685C] text-xs font-mono">
                      Tidak ada data grafik area
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
