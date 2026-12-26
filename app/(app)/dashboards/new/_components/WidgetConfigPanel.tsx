"use client";

import { Trash2, Copy, Palette, Maximize2 } from "lucide-react";
import type { WidgetType } from "@/components/dashboard/WidgetRenderer";
import AnalyticConfigFields from "./AnalyticConfigFields";
import { DISTINCT_AGG, isAnalyticType, supportsDistinctCount } from "@/lib/widget-types";
import { WidgetConfig, Widget, TableOption, ColumnInfo, PALETTE_ITEMS } from "./constants";

export default function WidgetConfigPanel({
  selectedWidget,
  updateWidget,
  updateWidgetConfig,
  tables,
  widgetColumns,
  distinctValues,
  loadingDistinctValues,
  resizeWidget,
  duplicateWidget,
  removeWidget,
}: {
  selectedWidget: Widget;
  updateWidget: (id: string, patch: Partial<Widget>) => void;
  updateWidgetConfig: (id: string, patch: Partial<WidgetConfig>) => void;
  tables: TableOption[];
  widgetColumns: ColumnInfo[];
  distinctValues: string[];
  loadingDistinctValues: boolean;
  resizeWidget: (id: string, w: number, h: number) => void;
  duplicateWidget: (id: string) => void;
  removeWidget: (id: string) => void;
}) {
  return (
    <aside className="w-full md:w-76 shrink-0 bg-(--bg-root) border-t md:border-t-0 md:border-l border-(--border-subtle) p-4 overflow-y-auto">
      <h2 className="text-xs uppercase tracking-widest text-(--text-muted) font-semibold mb-3">
        Pengaturan Widget
      </h2>
      <div className="bg-white rounded-xl border border-(--border-subtle) p-3.5 max-h-[calc(100vh-160px)] overflow-y-auto">
        <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Judul</span>
          <input type="text" value={selectedWidget.title} onChange={(e) => updateWidget(selectedWidget.id, { title: e.target.value })} className="input" style={{ fontSize: 12, padding: "7px 10px" }} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Tipe</span>
          <div className="select-wrap">
            <select value={selectedWidget.type} onChange={(e) => {
              const type = e.target.value as WidgetType;
              updateWidget(selectedWidget.id, { type });
              if (selectedWidget.config.aggregation === DISTINCT_AGG && !supportsDistinctCount(type)) {
                updateWidgetConfig(selectedWidget.id, { aggregation: "COUNT" });
              }
            }} style={{ fontSize: 12, padding: "7px 10px" }}>
              {PALETTE_ITEMS.map(p => <option key={p.type} value={p.type}>{p.label}</option>)}
            </select>
          </div>
        </label>
        {/* Data Source (not required for TEXT) */}
        {selectedWidget.type !== "TEXT" && (
          <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Sumber Data</span>
            <div className="select-wrap">
              <select
                value={
                  selectedWidget.config.dataSource && selectedWidget.config.dataSource.includes("/")
                    ? `${selectedWidget.config.dataSource.split("/")[0].toLowerCase()}/${selectedWidget.config.dataSource.split("/").slice(1).join("/")}`
                    : selectedWidget.config.dataSource
                }
                onChange={(e) => updateWidgetConfig(selectedWidget.id, { dataSource: e.target.value })}
                style={{ fontSize: 12, padding: "7px 10px" }}
              >
                <option value="">Pilih sumber…</option>
                {tables.map((t) => {
                  const key = `${String(t.layer || "").toLowerCase()}/${t.tableName}`;
                  return (
                    <option key={key} value={key}>
                      [{String(t.layer || "").toUpperCase()}] {t.displayName || t.tableName}
                    </option>
                  );
                })}
              </select>
            </div>
          </label>
        )}

        {/* TEXT-specific config */}
        {selectedWidget.type === "TEXT" && (
          <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
            <p style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 8 }}>Isi Teks</p>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Catatan / Narasi / Analisis</span>
              <textarea
                rows={6}
                value={selectedWidget.config.content || ""}
                onChange={(e) => updateWidgetConfig(selectedWidget.id, { content: e.target.value })}
                placeholder="Tulis ringkasan data, petunjuk pembacaan, atau highlight kesimpulan di sini..."
                className="input"
                style={{ fontSize: 12, padding: "8px 10px", resize: "vertical", minHeight: 110, lineHeight: 1.5 }}
              />
            </label>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6, marginBottom: 0 }}>
              💡 Tips: Paragraf dan baris baru akan dipertahankan pada tampilan dashboard.
            </p>
          </div>
        )}

        {/* KPI-specific config */}
        {selectedWidget.type === "KPI" && widgetColumns.length > 0 && (
          <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
            <p style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 10 }}>Pengaturan KPI</p>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Kolom Nilai</span>
              <div className="select-wrap">
                <select value={selectedWidget.config.kpiField} onChange={(e) => updateWidgetConfig(selectedWidget.id, { kpiField: e.target.value, xField: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                  <option value="">Pilih kolom…</option>
                  {widgetColumns.filter(c => c.type === "numeric" || c.type === "date").map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                  {widgetColumns.filter(c => c.type === "text" || c.type === "categorical").map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                </select>
              </div>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Agregasi</span>
              <div className="select-wrap">
                <select value={selectedWidget.config.aggregation} onChange={(e) => updateWidgetConfig(selectedWidget.id, { aggregation: e.target.value, yField: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                  <option value="SUM">SUM — Total</option>
                  <option value="AVG">AVG — Rata-rata</option>
                  <option value="COUNT">COUNT — Jumlah baris</option>
                  <option value="MIN">MIN — Minimum</option>
                  <option value="MAX">MAX — Maksimum</option>
                  <option value={DISTINCT_AGG}>UNIK — Jumlah nilai berbeda</option>
                </select>
              </div>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 0 }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Kelompokkan (opsional)</span>
              <div className="select-wrap">
                <select value={selectedWidget.config.groupBy} onChange={(e) => updateWidgetConfig(selectedWidget.id, { groupBy: e.target.value })} style={{ fontSize: 12, padding: "7px 10px" }}>
                  <option value="">Tanpa pengelompokan</option>
                  {widgetColumns.filter(c => c.type === "categorical" || c.type === "text").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </label>
          </div>
        )}
        {widgetColumns.length > 0 && (selectedWidget.type === "KPI" || isAnalyticType(selectedWidget.type)) && (
          <AnalyticConfigFields widget={selectedWidget} columns={widgetColumns} update={(patch) => updateWidgetConfig(selectedWidget.id, patch)} />
        )}
        {/* Chart axis fields */}
        {selectedWidget.type !== "KPI" && selectedWidget.type !== "TEXT" && !isAnalyticType(selectedWidget.type) && widgetColumns.length > 0 && (
          <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
            <p style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 10 }}>
              {selectedWidget.type === "TABLE" ? "Kolom" : "Kolom Sumbu"}
            </p>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {selectedWidget.type === "PIE" ? "Label" : selectedWidget.type === "TABLE" ? "Tampilkan kolom" : "Sumbu X"}
              </span>
              <div className="select-wrap">
                <select value={selectedWidget.config.xField} onChange={(e) => {
                  const isDate = widgetColumns.find((c) => c.name === e.target.value)?.type === "date";
                  const current = selectedWidget.config.dateGranularity;
                  updateWidgetConfig(selectedWidget.id, {
                    xField: e.target.value,
                    dateGranularity: isDate ? (current && current !== "raw" ? current : "auto") : "",
                  });
                }} style={{ fontSize: 12, padding: "7px 10px" }}>
                  <option value="">Pilih kolom…</option>
                  {selectedWidget.type === "LINE" || selectedWidget.type === "AREA" 
                    ? widgetColumns.filter(c => c.type === "date" || c.type === "numeric").map(c => <option key={c.name} value={c.name}>{c.name}</option>)
                    : widgetColumns.filter(c => c.type !== "date").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </label>
            {selectedWidget.type !== "TABLE" && (
              <>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Agregasi</span>
                  <div className="select-wrap">
                    <select
                      value={selectedWidget.config.aggregation}
                      onChange={(e) => {
                        const aggregation = e.target.value;
                        // Unique counts take any column; other aggregates only numeric ones.
                        const resetColumn = aggregation === DISTINCT_AGG || selectedWidget.config.aggregation === DISTINCT_AGG;
                        updateWidgetConfig(selectedWidget.id, resetColumn ? { aggregation, yField: "", yFields: [] } : { aggregation });
                      }}
                      style={{ fontSize: 12, padding: "7px 10px" }}
                    >
                      <option value="COUNT">COUNT — Jumlah baris</option>
                      <option value="SUM">SUM — Total</option>
                      <option value="AVG">AVG — Rata-rata</option>
                      <option value="MIN">MIN — Minimum</option>
                      <option value="MAX">MAX — Maksimum</option>
                      {supportsDistinctCount(selectedWidget.type) && <option value={DISTINCT_AGG}>UNIK — Jumlah nilai berbeda</option>}
                    </select>
                  </div>
                </label>
                {selectedWidget.config.aggregation === DISTINCT_AGG && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Hitung nilai unik dari</span>
                    <div className="select-wrap">
                      <select
                        value={selectedWidget.config.yField}
                        onChange={(e) => updateWidgetConfig(selectedWidget.id, { yField: e.target.value, yFields: e.target.value ? [e.target.value] : [] })}
                        style={{ fontSize: 12, padding: "7px 10px" }}
                      >
                        <option value="">Pilih kolom…</option>
                        {widgetColumns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                  </label>
                )}
                {selectedWidget.config.aggregation !== "COUNT" && selectedWidget.config.aggregation !== DISTINCT_AGG && (
                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        {selectedWidget.type === "PIE" ? "Nilai (sumbu Y)" : "Nilai / Multi-Seri (sumbu Y)"}
                      </span>
                      {selectedWidget.type !== "PIE" && (
                        <span style={{ fontSize: 12, color: "#0D5C46" }}>Pilih ≥ 1 metrik</span>
                      )}
                    </div>
                    {selectedWidget.type === "PIE" ? (
                      <div className="select-wrap">
                        <select aria-label="Kolom sumbu Y"
                          value={selectedWidget.config.yField}
                          onChange={(e) => updateWidgetConfig(selectedWidget.id, { yField: e.target.value, yFields: [e.target.value] })}
                          style={{ fontSize: 12, padding: "7px 10px" }}
                        >
                          <option value="">Pilih kolom…</option>
                          {widgetColumns.filter(c => c.type === "numeric").map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "var(--bg-surface)", padding: 8, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)", maxHeight: 130, overflowY: "auto" }}>
                        {widgetColumns.filter(c => c.type === "numeric").map((col) => {
                          const activeList = Array.isArray(selectedWidget.config.yFields) && selectedWidget.config.yFields.length > 0
                            ? selectedWidget.config.yFields
                            : selectedWidget.config.yField ? [selectedWidget.config.yField] : [];
                          const isChecked = activeList.includes(col.name);
                          return (
                            <label key={col.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer", color: isChecked ? "#0D5C46" : "var(--text-primary)" }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  let updated: string[];
                                  if (e.target.checked) {
                                    updated = [...activeList, col.name];
                                  } else {
                                    updated = activeList.filter(k => k !== col.name);
                                  }
                                  updateWidgetConfig(selectedWidget.id, {
                                    yFields: updated,
                                    yField: updated[0] || "",
                                  });
                                }}
                                style={{ accentColor: "#0D5C46", cursor: "pointer" }}
                              />
                              <span>{col.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Universal Filter (WHERE) for ALL Data Widget Types */}
        {selectedWidget.type !== "TEXT" && widgetColumns.length > 0 && (
          <div style={{ padding: 12, marginBottom: 10, borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
            <p style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0D5C46", fontWeight: 600, marginBottom: 8 }}>Filter (WHERE)</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Kolom</span>
                <div className="select-wrap">
                  <select value={selectedWidget.config.filterField} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterField: e.target.value, filterValue: "" })} style={{ fontSize: 12, padding: "5px 8px" }}>
                    <option value="">All data</option>
                    {widgetColumns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Nilai</span>
                {selectedWidget.config.filterField ? (
                  loadingDistinctValues ? (
                    <span style={{ fontSize: 12, color: "var(--text-muted)", padding: "5px 8px" }}>Memuat…</span>
                  ) : distinctValues.length > 0 ? (
                    <div className="select-wrap">
                      <select value={selectedWidget.config.filterValue} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterValue: e.target.value })} style={{ fontSize: 12, padding: "5px 8px" }}>
                        <option value="">Semua</option>
                        {distinctValues.map(v => <option key={v} value={String(v)}>{String(v)}</option>)}
                      </select>
                    </div>
                  ) : (
                    <input type="text" value={selectedWidget.config.filterValue} onChange={(e) => updateWidgetConfig(selectedWidget.id, { filterValue: e.target.value })} placeholder="Ketik…" className="input" style={{ fontSize: 12, padding: "5px 8px" }} />
                  )
                ) : (
                  <input type="text" value="" placeholder="Pilih kolom dulu" disabled className="input" style={{ fontSize: 12, padding: "5px 8px", opacity: 0.4 }} />
                )}
              </label>
            </div>
          </div>
        )}

        {/* Sort (ORDER BY) for Charts & Tables */}
        {selectedWidget.type !== "KPI" && selectedWidget.type !== "TEXT" && !isAnalyticType(selectedWidget.type) && widgetColumns.length > 0 && (
          <div className="bg-(--bg-root) border border-(--border-subtle) rounded-lg p-3 mb-2.5">
            <p className="text-xs uppercase tracking-[0.06em] text-(--emerald-700) font-semibold mb-2">
              Sort (ORDER BY)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Urutkan Menurut</span>
                <div className="select-wrap">
                  <select
                    value={selectedWidget.config.sortField || ""}
                    onChange={(e) => updateWidgetConfig(selectedWidget.id, { sortField: e.target.value })}
                    style={{ fontSize: 12, padding: "5px 8px" }}
                  >
                    <option value="">Bawaan</option>
                    {selectedWidget.type === "TABLE" ? (
                      widgetColumns.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="name">Label (sumbu X)</option>
                        <option value="value">Nilai Metrik</option>
                        {Array.isArray(selectedWidget.config.yFields) &&
                          selectedWidget.config.yFields.length > 1 &&
                          selectedWidget.config.yFields.map((yf) => (
                            <option key={yf} value={yf}>
                              {yf}
                            </option>
                          ))}
                      </>
                    )}
                  </select>
                </div>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Arah</span>
                <div className="select-wrap">
                  <select
                    value={selectedWidget.config.sortDir || "ASC"}
                    onChange={(e) => updateWidgetConfig(selectedWidget.id, { sortDir: e.target.value })}
                    style={{ fontSize: 12, padding: "5px 8px" }}
                  >
                    <option value="ASC">ASC ↑ (Terkecil / A-Z)</option>
                    <option value="DESC">DESC ↓ (Terbesar / Z-A)</option>
                  </select>
                </div>
              </label>
            </div>
          </div>
        )}

        {/* Number Formatting (Paket 4) + Chart Variants & BI Controls (Paket 5 & 6) */}
        {selectedWidget.type !== "TEXT" && selectedWidget.type !== "TABLE" && (
          <div className="bg-(--bg-root) border border-(--border-subtle) rounded-lg p-3 mb-2.5">
            <p className="text-xs uppercase tracking-[0.06em] text-(--emerald-700) font-semibold mb-2">
              Format Angka & Varian
            </p>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Format</span>
                <div className="select-wrap">
                  <select
                    value={selectedWidget.config.numberFormat || "standard"}
                    onChange={(e) => updateWidgetConfig(selectedWidget.id, { numberFormat: e.target.value })}
                    style={{ fontSize: 12, padding: "5px 8px" }}
                  >
                    <option value="standard">Standar (1.250)</option>
                    <option value="compact">Ringkas (1,2 Jt / M)</option>
                    <option value="currency_idr">Rupiah (Rp)</option>
                    <option value="percent">Persentase (%)</option>
                  </select>
                </div>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Desimal</span>
                <input
                  type="number"
                  min={0}
                  max={4}
                  value={selectedWidget.config.decimals ?? ""}
                  onChange={(e) =>
                    updateWidgetConfig(selectedWidget.id, {
                      decimals: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="Otomatis"
                  className="input"
                  style={{ fontSize: 12, padding: "5px 8px" }}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Awalan</span>
                <input
                  type="text"
                  value={selectedWidget.config.prefix || ""}
                  onChange={(e) => updateWidgetConfig(selectedWidget.id, { prefix: e.target.value })}
                  placeholder="mis. IDR "
                  className="input"
                  style={{ fontSize: 12, padding: "5px 8px" }}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-(--text-muted)">Akhiran</span>
                <input
                  type="text"
                  value={selectedWidget.config.suffix || ""}
                  onChange={(e) => updateWidgetConfig(selectedWidget.id, { suffix: e.target.value })}
                  placeholder="mis. unit"
                  className="input"
                  style={{ fontSize: 12, padding: "5px 8px" }}
                />
              </label>
            </div>

            {/* Time-Series Granularity (Paket 5) */}
            {(selectedWidget.type === "LINE" || selectedWidget.type === "AREA" || selectedWidget.type === "BAR" || selectedWidget.type === "COMBO") && (
              <label className="flex flex-col gap-1 mb-2">
                <span className="text-xs text-(--text-muted)">Kelompokkan waktu</span>
                <div className="select-wrap">
                  <select
                    value={selectedWidget.config.dateGranularity || "raw"}
                    onChange={(e) => updateWidgetConfig(selectedWidget.id, { dateGranularity: e.target.value })}
                    style={{ fontSize: 12, padding: "5px 8px" }}
                  >
                    <option value="auto">Otomatis (sesuai rentang data)</option>
                    <option value="raw">Asli (tanpa pengelompokan)</option>
                    <option value="minute">Per Menit (YYYY-MM-DD HH:MM)</option>
                    <option value="hour">Per Jam (YYYY-MM-DD HH:00)</option>
                    <option value="day">Harian (YYYY-MM-DD)</option>
                    <option value="week">Mingguan (ISO Week)</option>
                    <option value="month">Bulanan (YYYY-MM)</option>
                    <option value="quarter">Kuartalan (YYYY-Q)</option>
                    <option value="year">Tahunan (YYYY)</option>
                  </select>
                </div>
              </label>
            )}

            {/* KPI / Gauge Target Value */}
            {(selectedWidget.type === "KPI" || selectedWidget.type === "GAUGE") && (
              <label className="flex flex-col gap-1 mb-2">
                <span className="text-xs text-(--text-muted)">Nilai Target</span>
                <input
                  type="number"
                  value={selectedWidget.config.targetValue ?? ""}
                  onChange={(e) =>
                    updateWidgetConfig(selectedWidget.id, {
                      targetValue: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="mis. 100000000"
                  className="input"
                  style={{ fontSize: 12, padding: "5px 8px" }}
                />
              </label>
            )}

            {/* Bar Orientation & Stacked toggles */}
            {selectedWidget.type === "BAR" && (
              <div className="flex items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs text-(--text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedWidget.config.orientation === "horizontal"}
                    onChange={(e) =>
                      updateWidgetConfig(selectedWidget.id, {
                        orientation: e.target.checked ? "horizontal" : "vertical",
                      })
                    }
                    style={{ accentColor: "#0D5C46" }}
                  />
                  <span>Horizontal</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-(--text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedWidget.config.stacked)}
                    onChange={(e) => updateWidgetConfig(selectedWidget.id, { stacked: e.target.checked })}
                    style={{ accentColor: "#0D5C46" }}
                  />
                  <span>Stacked</span>
                </label>
              </div>
            )}

            {selectedWidget.type === "PIE" && (
              <label className="inline-flex items-center gap-1.5 text-xs text-(--text-secondary) cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={selectedWidget.config.donut !== false}
                  onChange={(e) => updateWidgetConfig(selectedWidget.id, { donut: e.target.checked })}
                  style={{ accentColor: "#0D5C46" }}
                />
                <span>Donut dengan Total Tengah</span>
              </label>
            )}
          </div>
        )}

        {/* Color picker */}
        <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            <Palette style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} /> Warna
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input type="color" value={selectedWidget.config.color} onChange={(e) => updateWidgetConfig(selectedWidget.id, { color: e.target.value })} style={{ width: 28, height: 28, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-default)", cursor: "pointer", padding: 0, background: "transparent" }} />
            <input type="text" value={selectedWidget.config.color} onChange={(e) => updateWidgetConfig(selectedWidget.id, { color: e.target.value })} className="input" style={{ flex: 1, fontSize: 12, padding: "7px 10px", fontFamily: "monospace" }} />
          </div>
        </label>
        {/* Resize presets */}
        <div style={{ marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
            <Maximize2 style={{ width: 12, height: 12, display: "inline", marginRight: 4 }} /> Ukuran
          </span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
            {[{ w: 3, h: 2, label: "S" }, { w: 4, h: 3, label: "M" }, { w: 6, h: 4, label: "L" }, { w: 12, h: 4, label: "Lebar" }].map(sz => (
              <button key={sz.label} onClick={() => resizeWidget(selectedWidget.id, sz.w, sz.h)}
                className="btn btn-ghost"
                style={{
                  padding: "4px 6px", fontSize: 12, justifyContent: "center",
                  ...(selectedWidget.gridW === sz.w && selectedWidget.gridH === sz.h 
                    ? { borderColor: "#0D5C46", color: "#0D5C46", background: "#E6F2EE" } 
                    : {})
              }}>{sz.label} {sz.w}×{sz.h}</button>
            ))}</div>
        </div>
        {/* Duplicate & Delete */}
        <button
          type="button"
          onClick={() => duplicateWidget(selectedWidget.id)}
          className="btn btn-secondary w-full justify-center text-xs mb-2"
        >
          <Copy style={{ width: 13, height: 13 }} /> Duplikat Widget
        </button>
        <button
          type="button"
          onClick={() => { removeWidget(selectedWidget.id); }}
          className="btn btn-danger"
          style={{ width: "100%", justifyContent: "center", fontSize: 12 }}
        >
          <Trash2 style={{ width: 13, height: 13 }} /> Hapus Widget
        </button>
      </div>
    </aside>
  );
}
