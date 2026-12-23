"use client";

import { Table2, LayoutDashboard, TrendingUp, PenTool } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { authFetch } from "@/lib/auth-client";
import { bindPresetToTable, instantiateSavedTemplate, type DashboardPresetSpec, type PresetWidgetTemplate, type TemplateCategory } from "@/lib/dashboard-presets";
import type { GeneratedWidgetSpec } from "@/lib/ai-dashboard-generator";
import { TableOption, ColumnInfo, TemplateOption } from "./constants";

const TEMPLATES: TemplateOption[] = [
  { id: "overview", icon: "LayoutDashboard", label: "Ringkasan Cepat", desc: "KPI cards + 1 chart + table. Cocok untuk lihat data sekilas.", layout: "overview" },
  { id: "deep", icon: "TrendingUp", label: "Analisis Mendalam", desc: "KPI + bar + pie + trend. Cocok untuk analisa mendalam.", layout: "deep" },
  { id: "table", icon: "Table2", label: "Penjelajah Tabel", desc: "Full table + filter + row count. Cocok eksplorasi data.", layout: "table" },
  { id: "custom", icon: "PenTool", label: "Kustom", desc: "Mulai dari grid kosong, tambah widget manual.", layout: "custom" },
];

export interface SavedTemplate {
  id: string;
  dbId: number;
  name: string;
  description: string;
  category: TemplateCategory;
  isShared: boolean;
  canDelete: boolean;
  widgets: PresetWidgetTemplate[];
}

export default function TemplateGallery({
  selectedTableKey,
  onSelectTable,
  tables,
  loadingColumns,
  tableColumns,
  onGenerate,
  templateFilter,
  setTemplateFilter,
  presets,
  savedTemplates,
  setSavedTemplates,
  onApply,
}: {
  selectedTableKey: string;
  onSelectTable: (key: string) => void;
  tables: TableOption[];
  loadingColumns: boolean;
  tableColumns: ColumnInfo[];
  onGenerate: (template: TemplateOption) => void;
  templateFilter: "ALL" | TemplateCategory;
  setTemplateFilter: (category: "ALL" | TemplateCategory) => void;
  presets: DashboardPresetSpec[];
  savedTemplates: SavedTemplate[];
  setSavedTemplates: Dispatch<SetStateAction<SavedTemplate[]>>;
  onApply: (widgets: GeneratedWidgetSpec[], suggestedName: string) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-(--border-subtle) shadow-xs p-6 mb-4">
      <div className="mb-5">
        <h2
          className="text-xl text-(--text-primary) m-0 mb-1.5"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Mulai dari Data
        </h2>
        <p className="text-(--text-secondary) text-xs m-0">
          Pilih tabel lakehouse, lalu pilih template — widget auto-generated berdasarkan struktur data
        </p>
      </div>
      <div className="select-wrap" style={{ maxWidth: 420, marginBottom: 16 }}>
        <select aria-label="Tabel lakehouse" value={selectedTableKey} onChange={(e) => { onSelectTable(e.target.value); }}>
          <option value="">Pilih tabel lakehouse…</option>
          {tables.map((t) => <option key={t.layer + "/" + t.tableName} value={t.layer + "/" + t.tableName}>{t.displayName || t.tableName} ({t.layer} · {t.rowsCount || 0} baris)</option>)}
        </select>
      </div>
      {loadingColumns && <div className="skeleton" style={{ width: 200, height: 16, borderRadius: "var(--radius-sm)" }} />}
      {!loadingColumns && tableColumns.length > 0 && (
        <div>
          <p className="text-xs text-(--text-muted) mb-3">
            {tableColumns.length} kolom · {tableColumns.filter(c => c.type === "numeric").length} numerik · {tableColumns.filter(c => c.type === "date").length} tanggal
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {TEMPLATES.map((tmpl) => (
              <button
                key={tmpl.id}
                onClick={() => onGenerate(tmpl)}
                className="p-4 text-left cursor-pointer rounded-xl bg-(--bg-root) border border-(--border-subtle) hover:border-(--emerald-700) hover:bg-white transition-all"
              >
                <div className="text-(--emerald-700) mb-2">
                  {tmpl.icon === "LayoutDashboard" ? <LayoutDashboard size={20} /> : 
                   tmpl.icon === "TrendingUp" ? <TrendingUp size={20} /> : 
                   tmpl.icon === "Table2" ? <Table2 size={20} /> : <PenTool size={20} />}
                </div>
                <div className="text-sm font-medium text-(--text-primary)" style={{ fontFamily: "var(--font-display)" }}>{tmpl.label}</div>
                <div className="text-xs text-(--text-muted) mt-1 leading-relaxed">{tmpl.desc}</div>
              </button>
            ))}
          </div>

          {/* Preset Gallery & Saved Templates */}
          <div className="mt-6 pt-5 border-t border-(--border-subtle)">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <div className="text-xs font-semibold text-(--text-primary)">
                Galeri Preset Industri &amp; Template Tim
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(["ALL", "IOT", "SALES", "QUALITY", "CUSTOM"] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTemplateFilter(cat)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                      templateFilter === cat
                        ? "bg-(--emerald-700) text-white border-(--emerald-700)"
                        : "bg-white text-(--text-secondary) border-(--border-default) hover:border-(--emerald-700)"
                    }`}
                  >
                    {cat === "ALL" ? "Semua" : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {presets
                .filter((p) => templateFilter === "ALL" || p.category === templateFilter)
                .map((preset) => {
                  const schemaCols = tableColumns.map((c) => ({
                    name: c.name,
                    type: c.pgType || c.type,
                  }));
                  const check = bindPresetToTable(preset, schemaCols, selectedTableKey);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!check.compatible}
                      onClick={() => {
                        if (!check.compatible) return;
                        const tblLabel =
                          tables.find((t) => `${t.layer}/${t.tableName}` === selectedTableKey)?.displayName ||
                          selectedTableKey.split("/").slice(1).join("/");
                        onApply(check.widgets, `${preset.name} — ${tblLabel}`);
                      }}
                      className={`p-4 text-left rounded-xl border transition-all ${
                        check.compatible
                          ? "bg-white border-(--border-subtle) hover:border-(--emerald-700) cursor-pointer"
                          : "bg-(--bg-root) border-(--border-subtle) opacity-60 cursor-not-allowed"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-(--emerald-tint) text-(--emerald-700)">
                          {preset.category}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            check.compatible ? "text-(--emerald-700)" : "text-(--danger-700)"
                          }`}
                        >
                          {check.compatible
                            ? "Cocok"
                            : `Kurang ${check.missingSlots.join(", ")}`}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-(--text-primary)">
                        {preset.name}
                      </div>
                      <div className="text-xs text-(--text-muted) mt-1 leading-relaxed">
                        {preset.description}
                      </div>
                    </button>
                  );
                })}

              {savedTemplates
                .filter((t) => templateFilter === "ALL" || t.category === templateFilter)
                .map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="p-4 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) transition-all flex flex-col justify-between gap-2"
                  >
                    <div
                      className="cursor-pointer"
                      onClick={() => {
                        const inst = instantiateSavedTemplate(tmpl.widgets, selectedTableKey);
                        onApply(inst, tmpl.name);
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-(--gold-tint) text-(--gold-700)">
                          {tmpl.category}
                        </span>
                        <span className="text-xs text-(--text-muted)">
                          {tmpl.isShared ? "Dibagikan ke Tim" : "Pribadi"}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-(--text-primary)">{tmpl.name}</div>
                      <div className="text-xs text-(--text-muted) mt-1">
                        {tmpl.description || `${tmpl.widgets.length} widget tersimpan`}
                      </div>
                    </div>
                    {tmpl.canDelete && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await authFetch(`/api/dashboard-templates?id=${tmpl.dbId}`, {
                            method: "DELETE",
                          });
                          if (res.ok) {
                            setSavedTemplates((prev) => prev.filter((item) => item.id !== tmpl.id));
                          }
                        }}
                        className="self-end text-xs text-(--danger-700) hover:underline bg-transparent border-0 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
