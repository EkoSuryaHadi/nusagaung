"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  FieldMappingItem,
  StringTransformItem,
  CoalesceRuleItem,
  ConfigState,
} from "./constants";
import { Field } from "./ui";

// ──────────────────────────────────────────────
// Transform Visual Builder Panel
// ──────────────────────────────────────────────

export function TransformConfigPanel({
  config,
  set,
  availableColumns = [],
}: {
  config: ConfigState;
  set: (k: keyof ConfigState, v: unknown) => void;
  availableColumns?: string[];
}) {
  const [tab, setTab] = useState<"mapping" | "string" | "coalesce" | "formula">("mapping");

  const fieldMappings: FieldMappingItem[] = Array.isArray(config.fieldMappings) ? config.fieldMappings : [];
  const stringTransforms: StringTransformItem[] = Array.isArray(config.stringTransforms) ? config.stringTransforms : [];
  const coalesceRules: CoalesceRuleItem[] = Array.isArray(config.coalesceRules) ? config.coalesceRules : [];

  const updateMapping = (index: number, patch: Partial<FieldMappingItem>) => {
    const updated = [...fieldMappings];
    updated[index] = { ...updated[index], ...patch };
    set("fieldMappings", updated);
  };

  const addMapping = () => {
    set("fieldMappings", [
      ...fieldMappings,
      { sourceCol: availableColumns[0] || "", targetCol: "", castType: "KEEP" },
    ]);
  };

  const removeMapping = (index: number) => {
    set("fieldMappings", fieldMappings.filter((_, i) => i !== index));
  };

  const updateStringTransform = (index: number, patch: Partial<StringTransformItem>) => {
    const updated = [...stringTransforms];
    updated[index] = { ...updated[index], ...patch };
    set("stringTransforms", updated);
  };

  const addStringTransform = () => {
    set("stringTransforms", [
      ...stringTransforms,
      { col: availableColumns[0] || "", op: "TRIM" },
    ]);
  };

  const removeStringTransform = (index: number) => {
    set("stringTransforms", stringTransforms.filter((_, i) => i !== index));
  };

  const updateCoalesce = (index: number, patch: Partial<CoalesceRuleItem>) => {
    const updated = [...coalesceRules];
    updated[index] = { ...updated[index], ...patch };
    set("coalesceRules", updated);
  };

  const addCoalesce = () => {
    set("coalesceRules", [
      ...coalesceRules,
      { col: availableColumns[0] || "", defaultValue: "0" },
    ]);
  };

  const removeCoalesce = (index: number) => {
    set("coalesceRules", coalesceRules.filter((_, i) => i !== index));
  };

  const addFormulaPreset = (preset: string) => {
    const curr = (config.calculatedColumns || "").trim();
    if (!curr) {
      set("calculatedColumns", preset);
    } else if (!curr.includes(preset)) {
      set("calculatedColumns", curr + "\n" + preset);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab navigation */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-(--bg-sidebar) border border-(--border-subtle) text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("mapping")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "mapping"
              ? "bg-(--emerald-700) text-white font-semibold shadow-xs"
              : "text-(--text-secondary) hover:text-(--text-primary)"
          }`}
          title="Pemetaan Kolom & Safe Cast"
        >
          <span>🔄 Cast</span>
          {fieldMappings.length > 0 && (
            <span className={`text-xs px-1 rounded-full ${tab === "mapping" ? "bg-white/20 text-white" : "bg-(--emerald-tint) text-(--emerald-700)"}`}>
              {fieldMappings.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("string")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "string"
              ? "bg-(--emerald-700) text-white font-semibold shadow-xs"
              : "text-(--text-secondary) hover:text-(--text-primary)"
          }`}
          title="Operasi Teks"
        >
          <span>🧹 Teks</span>
          {stringTransforms.length > 0 && (
            <span className={`text-xs px-1 rounded-full ${tab === "string" ? "bg-white/20 text-white" : "bg-(--emerald-tint) text-(--emerald-700)"}`}>
              {stringTransforms.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("coalesce")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "coalesce"
              ? "bg-(--emerald-700) text-white font-semibold shadow-xs"
              : "text-(--text-secondary) hover:text-(--text-primary)"
          }`}
          title="Penanganan Null / Coalesce"
        >
          <span>🛡️ Null</span>
          {coalesceRules.length > 0 && (
            <span className={`text-xs px-1 rounded-full ${tab === "coalesce" ? "bg-white/20 text-white" : "bg-(--emerald-tint) text-(--emerald-700)"}`}>
              {coalesceRules.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("formula")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "formula"
              ? "bg-(--emerald-700) text-white font-semibold shadow-xs"
              : "text-(--text-secondary) hover:text-(--text-primary)"
          }`}
          title="Rumus Terhitung"
        >
          <span>📐 Rumus</span>
          {config.calculatedColumns?.trim() && (
            <span className={`w-1.5 h-1.5 rounded-full ${tab === "formula" ? "bg-white" : "bg-(--emerald-700)"}`} />
          )}
        </button>
      </div>

      {/* Datalist for Column Autocomplete */}
      {availableColumns.length > 0 && (
        <datalist id="transform-col-list">
          {availableColumns.map((col) => (
            <option key={col} value={col} />
          ))}
        </datalist>
      )}

      {/* TAB 1: FIELD MAPPING & SAFE CAST */}
      {tab === "mapping" && (
        <div className="space-y-3">
          <div className="text-xs text-(--text-muted) leading-relaxed">
            Petakan kolom sumber ke nama baru dan tentukan tipe data aman (<span className="text-(--emerald-700) font-semibold">SAFE_CAST</span>). Nilai cacat dikonversi otomatis tanpa menggagalkan proses.
          </div>

          {fieldMappings.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-(--border-default) bg-white text-xs text-(--text-muted)">
              Belum ada pemetaan kolom. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {fieldMappings.map((m, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-(--border-subtle) bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-(--emerald-700) font-semibold">#{idx + 1} Mapping</span>
                    <button
                      type="button"
                      onClick={() => removeMapping(idx)}
                      className="text-(--danger-700) hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus pemetaan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  {/* Source Col */}
                  <div>
                    <label className="text-xs text-(--text-muted) block mb-0.5">Kolom Asal</label>
                    <input aria-label="Kolom Asal"
                      list="transform-col-list"
                      value={m.sourceCol}
                      onChange={(e) => updateMapping(idx, { sourceCol: e.target.value })}
                      placeholder="Pilih / ketik nama kolom..."
                      className="input text-xs w-full py-1 px-2"
                    />
                  </div>

                  {/* Target Col & Type Cast */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Nama Baru (Opsional)</label>
                      <input aria-label="Nama Baru"
                        value={m.targetCol}
                        onChange={(e) => updateMapping(idx, { targetCol: e.target.value })}
                        placeholder="Nama target..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Tipe SAFE_CAST</label>
                      <select aria-label="Tipe SAFE_CAST"
                        value={m.castType}
                        onChange={(e) => updateMapping(idx, { castType: e.target.value as any })}
                        className="input text-xs w-full py-1 px-1.5"
                      >
                        <option value="KEEP">Tetap (No Cast)</option>
                        <option value="INTEGER">INTEGER (Bulat)</option>
                        <option value="FLOAT">FLOAT (Desimal)</option>
                        <option value="STRING">STRING (Teks)</option>
                        <option value="DATE">DATE (Tanggal)</option>
                        <option value="DATETIME">DATETIME (Waktu)</option>
                        <option value="BOOLEAN">BOOLEAN (True/False)</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={addMapping}
            className="w-full py-2 px-3 rounded-lg border border-(--emerald-border) bg-(--emerald-tint) hover:bg-[#D5EBE3] text-(--emerald-700) text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Pemetaan Kolom</span>
          </button>
        </div>
      )}

      {/* TAB 2: STRING OPERATIONS */}
      {tab === "string" && (
        <div className="space-y-3">
          <div className="text-xs text-(--text-muted) leading-relaxed">
            Bersihkan teks dari spasi liar, standarisasi kapitalisasi, atau bersihkan karakter tak diinginkan dengan pola Regex.
          </div>

          {stringTransforms.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-(--border-default) bg-white text-xs text-(--text-muted)">
              Belum ada aturan pembersihan string. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {stringTransforms.map((st, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-(--border-subtle) bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-(--emerald-700) font-semibold">#{idx + 1} Aturan String</span>
                    <button
                      type="button"
                      onClick={() => removeStringTransform(idx)}
                      className="text-(--danger-700) hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus aturan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Kolom Teks</label>
                      <input aria-label="Kolom Teks"
                        list="transform-col-list"
                        value={st.col}
                        onChange={(e) => updateStringTransform(idx, { col: e.target.value })}
                        placeholder="Nama kolom..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Operasi</label>
                      <select aria-label="Operasi"
                        value={st.op}
                        onChange={(e) => updateStringTransform(idx, { op: e.target.value as any })}
                        className="input text-xs w-full py-1 px-1.5"
                      >
                        <option value="TRIM">Trim (Hapus Spasi Ujung)</option>
                        <option value="UPPERCASE">Uppercase (HURUF BESAR)</option>
                        <option value="LOWERCASE">Lowercase (huruf kecil)</option>
                        <option value="REGEX_REPLACE">Regex Replace (Pola)</option>
                      </select>
                    </div>
                  </div>

                  {st.op === "REGEX_REPLACE" && (
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-(--border-subtle)">
                      <div>
                        <label className="text-xs text-(--text-muted) block mb-0.5">Pola Regex</label>
                        <input aria-label="Pola Regex"
                          value={st.pattern ?? ""}
                          onChange={(e) => updateStringTransform(idx, { pattern: e.target.value })}
                          placeholder="misal: [^0-9]"
                          className="input text-xs w-full py-1 px-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-(--text-muted) block mb-0.5">Ganti Dengan</label>
                        <input aria-label="Ganti Dengan"
                          value={st.replaceWith ?? ""}
                          onChange={(e) => updateStringTransform(idx, { replaceWith: e.target.value })}
                          placeholder="kosongkan jika hapus"
                          className="input text-xs w-full py-1 px-2 font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={addStringTransform}
            className="w-full py-2 px-3 rounded-lg border border-(--emerald-border) bg-(--emerald-tint) hover:bg-[#D5EBE3] text-(--emerald-700) text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Aturan Teks</span>
          </button>
        </div>
      )}

      {/* TAB 3: COALESCE / NULL HANDLING */}
      {tab === "coalesce" && (
        <div className="space-y-3">
          <div className="text-xs text-(--text-muted) leading-relaxed">
            Isi baris yang bernilai kosong (<span className="text-(--emerald-700) font-semibold">NULL / NaN</span>) dengan nilai default agar chart dan metrik agregasi tidak bolong.
          </div>

          {coalesceRules.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-(--border-default) bg-white text-xs text-(--text-muted)">
              Belum ada aturan Coalesce. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {coalesceRules.map((cr, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-(--border-subtle) bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-(--emerald-700) font-semibold">#{idx + 1} Aturan Coalesce</span>
                    <button
                      type="button"
                      onClick={() => removeCoalesce(idx)}
                      className="text-(--danger-700) hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus aturan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Kolom Target</label>
                      <input aria-label="Kolom Target"
                        list="transform-col-list"
                        value={cr.col}
                        onChange={(e) => updateCoalesce(idx, { col: e.target.value })}
                        placeholder="Nama kolom..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-(--text-muted) block mb-0.5">Nilai Default</label>
                      <input aria-label="Nilai Default"
                        value={cr.defaultValue}
                        onChange={(e) => updateCoalesce(idx, { defaultValue: e.target.value })}
                        placeholder="e.g. 0 atau Unknown"
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={addCoalesce}
            className="w-full py-2 px-3 rounded-lg border border-(--emerald-border) bg-(--emerald-tint) hover:bg-[#D5EBE3] text-(--emerald-700) text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Aturan Coalesce</span>
          </button>
        </div>
      )}

      {/* TAB 4: CALCULATED COLUMNS / FORMULAS */}
      {tab === "formula" && (
        <div className="space-y-3">
          <div className="text-xs text-(--text-muted) leading-relaxed">
            Hitung kolom baru menggunakan ekspresi matematika atau relasi antar kolom (satu formula per baris: <span className="font-mono text-(--emerald-700)">hasil = ekspresi</span>).
          </div>

          {/* Quick preset chips */}
          <div>
            <label className="text-xs text-(--text-muted) block mb-1">Contoh Cepat (Klik untuk menyisipkan):</label>
            <div className="flex flex-wrap gap-1.5">
              {[
                "total = price * qty",
                "net_amount = gross - discount",
                "margin = revenue - cost",
                "margin_pct = (margin / revenue) * 100",
              ].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => addFormulaPreset(p)}
                  className="px-2 py-0.5 rounded text-xs font-mono bg-(--bg-sidebar) hover:bg-(--emerald-tint) border border-(--border-default) text-(--emerald-700) transition-colors cursor-pointer"
                >
                  + {p}
                </button>
              ))}
            </div>
          </div>

          <Field label="Editor Rumus">
            <textarea aria-label="Kolom terhitung"
              value={config.calculatedColumns ?? ""}
              onChange={(e) => set("calculatedColumns", e.target.value)}
              rows={5}
              placeholder={"total = price * qty\nnet_amount = total - discount"}
              className="input resize-none font-mono text-xs leading-relaxed bg-(--bg-sidebar)"
            />
          </Field>
        </div>
      )}
    </div>
  );
}
