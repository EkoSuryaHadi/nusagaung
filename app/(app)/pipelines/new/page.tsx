"use client";

import { useState, useRef, useCallback, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { v4 as randomId } from "uuid";
import { authFetch } from "@/lib/auth-client";
import { StepIcon, GoalIcon, TemplateIcon } from "@/components/StepIcon";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { StudioStepCard, type MedallionTier } from "@/components/pipeline/StudioStepCard";
import {
  Compass,
  Save,
  Play,
  Loader2,
  Settings,
  Wrench,
  PenTool,
  LayoutGrid,
  Database,
  FileText,
  Layers,
  Plus,
  Trash2,
  ArrowRight,
  Sparkles,
  Type,
  ShieldCheck,
  Calculator,
  GitMerge,
  Sliders,
  HelpCircle,
  RefreshCw,
} from "lucide-react";

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export interface FieldMappingItem {
  sourceCol: string;
  targetCol: string;
  castType: "KEEP" | "STRING" | "INTEGER" | "FLOAT" | "DATE" | "DATETIME" | "BOOLEAN";
}

export interface StringTransformItem {
  col: string;
  op: "TRIM" | "UPPERCASE" | "LOWERCASE" | "REGEX_REPLACE";
  pattern?: string;
  replaceWith?: string;
}

export interface CoalesceRuleItem {
  col: string;
  defaultValue: string;
}

const STEP_TYPES = [
  { type: "SOURCE",         icon: "📥", label: "Source",       color: "emerald" },
  { type: "CLEAN",          icon: "🧹", label: "Clean",        color: "sky" },
  { type: "VALIDATE",       icon: "✅", label: "Validate",     color: "green" },
  { type: "TRANSFORM",      icon: "🔄", label: "Transform",    color: "blue" },
  { type: "JOIN",           icon: "🔗", label: "Join",         color: "violet" },
  { type: "FILTER",         icon: "🔍", label: "Filter",       color: "amber" },
  { type: "CATEGORIZE",     icon: "🏷️",  label: "Categorize",   color: "pink" },
  { type: "AGGREGATE",      icon: "📊", label: "Aggregate",    color: "orange" },
  { type: "SORT",           icon: "↕️",  label: "Sort",        color: "cyan" },
  { type: "PIVOT",          icon: "📐", label: "Pivot",        color: "purple" },
  { type: "ANOMALY_DETECT", icon: "🚨", label: "Anomaly (ML)", color: "purple" },
  { type: "OUTPUT",         icon: "📤", label: "Output",       color: "red" },
] as const;

type StepType = (typeof STEP_TYPES)[number]["type"];

interface PipelineNode {
  id: string;
  type: StepType;
  order: number;
  config: Record<string, unknown>;
}

export interface JoinKeyMapping {
  leftKey: string;
  rightKey: string;
}

export interface PipelineStepConfig {
  // SOURCE
  sourceId?: string;
  // CLEAN
  stripWhitespace?: boolean;
  deduplicate?: boolean;
  fillNulls?: boolean;
  fillNullsValue?: string;
  // VALIDATE
  validationRules?: string;
  validationMode?: string;
  // TRANSFORM - Visual Step Expression & Field Mapping Builder
  fieldMappings?: FieldMappingItem[];
  stringTransforms?: StringTransformItem[];
  coalesceRules?: CoalesceRuleItem[];
  calculatedColumns?: string;
  // JOIN - Advanced Visual Builder & Fuzzy Match
  joinType?: string;
  joinKey?: string;
  joinSource?: string;
  leftKeys?: string[];
  rightKeys?: string[];
  joinKeyMappings?: JoinKeyMapping[];
  fuzzyMatch?: boolean;
  fuzzyLeftKey?: string;
  fuzzyRightKey?: string;
  fuzzyThreshold?: number;
  // FILTER
  filterCondition?: string;
  // CATEGORIZE
  categorizeField?: string;
  categories?: string;
  // AGGREGATE
  groupBy?: string;
  aggregations?: string;
  // SORT
  sortField?: string;
  sortDirection?: string;
  // PIVOT
  pivotRows?: string;
  pivotColumns?: string;
  pivotValues?: string;
  // ANOMALY_DETECT
  anomalyColumns?: string;
  anomalyContamination?: number;
  // OUTPUT
  outputLayer?: string;
  outputTable?: string;
}

export type ConfigState = PipelineStepConfig;

const defaultConfig: Record<StepType, ConfigState> = {
  SOURCE:         { sourceId: "" },
  CLEAN:          { stripWhitespace: true, deduplicate: true, fillNulls: false, fillNullsValue: "" },
  VALIDATE:       { validationRules: "", validationMode: "flag" },
  TRANSFORM:      { calculatedColumns: "", fieldMappings: [], stringTransforms: [], coalesceRules: [] },
  JOIN:           { joinType: "INNER", joinKey: "", joinSource: "", leftKeys: [], rightKeys: [], joinKeyMappings: [{ leftKey: "", rightKey: "" }], fuzzyMatch: false, fuzzyThreshold: 0.75 },
  FILTER:         { filterCondition: "" },
  CATEGORIZE:     { categorizeField: "", categories: "" },
  AGGREGATE:      { groupBy: "", aggregations: "" },
  SORT:           { sortField: "", sortDirection: "ASC" },
  PIVOT:          { pivotRows: "", pivotColumns: "", pivotValues: "" },
  ANOMALY_DETECT: { anomalyColumns: "", anomalyContamination: 0.05 },
  OUTPUT:         { outputLayer: "SILVER", outputTable: "" },
};

// ──────────────────────────────────────────────
// Simple Mode: Goal-Based Wizard
// ──────────────────────────────────────────────

type SimpleGoalId = "clean" | "monthly-report" | "validate" | "dashboard-ready";

interface SimpleGoal {
  id: SimpleGoalId;
  icon: string;
  title: string;
  question: string;
  steps: StepType[];
  outputLayer: string;
  autoConfig: Record<string, Record<string, unknown>>;
  previewLabel: string;
}

const SIMPLE_GOALS: SimpleGoal[] = [
  {
    id: "clean",
    icon: "🧹",
    title: "Bersihkan Data",
    question: "Data saya kotor, ada yang kosong/duplikat",
    steps: ["SOURCE", "CLEAN", "OUTPUT"],
    outputLayer: "SILVER",
    autoConfig: {
      CLEAN: { stripWhitespace: true, deduplicate: true, fillNulls: true, fillNullsValue: "0" },
      OUTPUT: { outputLayer: "SILVER" },
    },
    previewLabel: "Hapus duplikat, isi kosong → Silver",
  },
  {
    id: "monthly-report",
    icon: "📅",
    title: "Laporan Bulanan",
    question: "Saya mau laporan per bulan/status",
    steps: ["SOURCE", "CLEAN", "AGGREGATE", "OUTPUT"],
    outputLayer: "GOLD",
    autoConfig: {
      CLEAN: { stripWhitespace: true, deduplicate: true, fillNulls: false },
      AGGREGATE: {
        groupBy: "Status",
        aggregations: "total = SUM(amount)\ncount = COUNT(*)\navg = AVG(amount)",
      },
      OUTPUT: { outputLayer: "GOLD" },
    },
    previewLabel: "Group per Status, hitung total/rata-rata → Gold",
  },
  {
    id: "validate",
    icon: "🔍",
    title: "Cari Masalah",
    question: "Cek mana data yang error/ganjil",
    steps: ["SOURCE", "CLEAN", "VALIDATE", "OUTPUT"],
    outputLayer: "SILVER",
    autoConfig: {
      CLEAN: { stripWhitespace: true, deduplicate: false, fillNulls: false },
      VALIDATE: {
        validationRules: "NOT_NULL:Bank_Ref\nNUMBER:Difference,min=0\nDATE:Transaction_Date",
        validationMode: "flag",
      },
      OUTPUT: { outputLayer: "SILVER" },
    },
    previewLabel: "Flag baris error, simpan hasil → Silver",
  },
  {
    id: "dashboard-ready",
    icon: "📊",
    title: "Siap Dashboard",
    question: "Langsung tampil di grafik/diagram",
    steps: ["SOURCE", "CLEAN", "AGGREGATE", "OUTPUT"],
    outputLayer: "GOLD",
    autoConfig: {
      CLEAN: { stripWhitespace: true, deduplicate: true, fillNulls: true, fillNullsValue: "0" },
      AGGREGATE: {
        groupBy: "Status",
        aggregations: "total = SUM(amount)\ncount = COUNT(*)\nmin = MIN(amount)\nmax = MAX(amount)\navg = AVG(amount)",
      },
      OUTPUT: { outputLayer: "GOLD" },
    },
    previewLabel: "Semua metrik: MIN, MAX, AVG, SUM, COUNT → Gold",
  },
];

interface SimpleSource {
  type: "datasource" | "lakehouse";
  id: number | string;
  name: string;
  rows: number;
  layer?: string;
  sourceId?: number;
  tableName?: string;
}

// ──────────────────────────────────────────────
// Transform Visual Builder Panel
// ──────────────────────────────────────────────

function TransformConfigPanel({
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
      <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#F4F0E8] border border-[#EAE5DA] text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setTab("mapping")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "mapping"
              ? "bg-[#0D5C46] text-white font-semibold shadow-xs"
              : "text-[#57534A] hover:text-[#1C1B18]"
          }`}
          title="Field Mapping & Safe Cast"
        >
          <span>🔄 Cast</span>
          {fieldMappings.length > 0 && (
            <span className={`text-[9px] px-1 rounded-full ${tab === "mapping" ? "bg-white/20 text-white" : "bg-[#E6F2EE] text-[#0D5C46]"}`}>
              {fieldMappings.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("string")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "string"
              ? "bg-[#0D5C46] text-white font-semibold shadow-xs"
              : "text-[#57534A] hover:text-[#1C1B18]"
          }`}
          title="String Operations"
        >
          <span>🧹 Teks</span>
          {stringTransforms.length > 0 && (
            <span className={`text-[9px] px-1 rounded-full ${tab === "string" ? "bg-white/20 text-white" : "bg-[#E6F2EE] text-[#0D5C46]"}`}>
              {stringTransforms.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("coalesce")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "coalesce"
              ? "bg-[#0D5C46] text-white font-semibold shadow-xs"
              : "text-[#57534A] hover:text-[#1C1B18]"
          }`}
          title="Null Handling / Coalesce"
        >
          <span>🛡️ Null</span>
          {coalesceRules.length > 0 && (
            <span className={`text-[9px] px-1 rounded-full ${tab === "coalesce" ? "bg-white/20 text-white" : "bg-[#E6F2EE] text-[#0D5C46]"}`}>
              {coalesceRules.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("formula")}
          className={`py-1.5 px-1 rounded flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
            tab === "formula"
              ? "bg-[#0D5C46] text-white font-semibold shadow-xs"
              : "text-[#57534A] hover:text-[#1C1B18]"
          }`}
          title="Calculated Formulas"
        >
          <span>📐 Rumus</span>
          {config.calculatedColumns?.trim() && (
            <span className={`w-1.5 h-1.5 rounded-full ${tab === "formula" ? "bg-white" : "bg-[#0D5C46]"}`} />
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
          <div className="text-[11px] text-[#6E685C] leading-relaxed">
            Petakan kolom sumber ke nama baru dan tentukan tipe data aman (<span className="text-[#0D5C46] font-semibold">SAFE_CAST</span>). Nilai cacat dikonversi otomatis tanpa menggagalkan proses.
          </div>

          {fieldMappings.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-[#DDD6C7] bg-white text-xs text-[#6E685C]">
              Belum ada pemetaan kolom. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {fieldMappings.map((m, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-[#EAE5DA] bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#0D5C46] font-semibold">#{idx + 1} Mapping</span>
                    <button
                      type="button"
                      onClick={() => removeMapping(idx)}
                      className="text-[#B42318] hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus pemetaan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  {/* Source Col */}
                  <div>
                    <label className="text-[10px] text-[#6E685C] block mb-0.5">Kolom Asal</label>
                    <input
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
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Nama Baru (Opsional)</label>
                      <input
                        value={m.targetCol}
                        onChange={(e) => updateMapping(idx, { targetCol: e.target.value })}
                        placeholder="Nama target..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Tipe SAFE_CAST</label>
                      <select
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
            className="w-full py-2 px-3 rounded-lg border border-[#BCE3D6] bg-[#E6F2EE] hover:bg-[#D5EBE3] text-[#0D5C46] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Pemetaan Kolom</span>
          </button>
        </div>
      )}

      {/* TAB 2: STRING OPERATIONS */}
      {tab === "string" && (
        <div className="space-y-3">
          <div className="text-[11px] text-[#6E685C] leading-relaxed">
            Bersihkan teks dari spasi liar, standarisasi kapitalisasi, atau bersihkan karakter tak diinginkan dengan pola Regex.
          </div>

          {stringTransforms.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-[#DDD6C7] bg-white text-xs text-[#6E685C]">
              Belum ada aturan pembersihan string. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {stringTransforms.map((st, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-[#EAE5DA] bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#0D5C46] font-semibold">#{idx + 1} Aturan String</span>
                    <button
                      type="button"
                      onClick={() => removeStringTransform(idx)}
                      className="text-[#B42318] hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus aturan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Kolom Teks</label>
                      <input
                        list="transform-col-list"
                        value={st.col}
                        onChange={(e) => updateStringTransform(idx, { col: e.target.value })}
                        placeholder="Nama kolom..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Operasi</label>
                      <select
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
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#EAE5DA]">
                      <div>
                        <label className="text-[10px] text-[#6E685C] block mb-0.5">Pola Regex</label>
                        <input
                          value={st.pattern ?? ""}
                          onChange={(e) => updateStringTransform(idx, { pattern: e.target.value })}
                          placeholder="misal: [^0-9]"
                          className="input text-xs w-full py-1 px-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#6E685C] block mb-0.5">Ganti Dengan</label>
                        <input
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
            className="w-full py-2 px-3 rounded-lg border border-[#BCE3D6] bg-[#E6F2EE] hover:bg-[#D5EBE3] text-[#0D5C46] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Aturan Teks</span>
          </button>
        </div>
      )}

      {/* TAB 3: COALESCE / NULL HANDLING */}
      {tab === "coalesce" && (
        <div className="space-y-3">
          <div className="text-[11px] text-[#6E685C] leading-relaxed">
            Isi baris yang bernilai kosong (<span className="text-[#0D5C46] font-semibold">NULL / NaN</span>) dengan nilai default agar chart dan metrik agregasi tidak bolong.
          </div>

          {coalesceRules.length === 0 ? (
            <div className="p-3 text-center rounded-lg border border-dashed border-[#DDD6C7] bg-white text-xs text-[#6E685C]">
              Belum ada aturan Coalesce. Klik tombol di bawah untuk menambah.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-85 overflow-y-auto pr-1">
              {coalesceRules.map((cr, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-[#EAE5DA] bg-white space-y-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#0D5C46] font-semibold">#{idx + 1} Aturan Coalesce</span>
                    <button
                      type="button"
                      onClick={() => removeCoalesce(idx)}
                      className="text-[#B42318] hover:text-[#912018] transition-colors p-1 cursor-pointer"
                      title="Hapus aturan ini"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Kolom Target</label>
                      <input
                        list="transform-col-list"
                        value={cr.col}
                        onChange={(e) => updateCoalesce(idx, { col: e.target.value })}
                        placeholder="Nama kolom..."
                        className="input text-xs w-full py-1 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#6E685C] block mb-0.5">Nilai Default</label>
                      <input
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
            className="w-full py-2 px-3 rounded-lg border border-[#BCE3D6] bg-[#E6F2EE] hover:bg-[#D5EBE3] text-[#0D5C46] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Tambah Aturan Coalesce</span>
          </button>
        </div>
      )}

      {/* TAB 4: CALCULATED COLUMNS / FORMULAS */}
      {tab === "formula" && (
        <div className="space-y-3">
          <div className="text-[11px] text-[#6E685C] leading-relaxed">
            Hitung kolom baru menggunakan ekspresi matematika atau relasi antar kolom (satu formula per baris: <span className="font-mono text-[#0D5C46]">hasil = ekspresi</span>).
          </div>

          {/* Quick preset chips */}
          <div>
            <label className="text-[10px] text-[#6E685C] block mb-1">Contoh Cepat (Klik untuk menyisipkan):</label>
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
                  className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#F4F0E8] hover:bg-[#E6F2EE] border border-[#DDD6C7] text-[#0D5C46] transition-colors cursor-pointer"
                >
                  + {p}
                </button>
              ))}
            </div>
          </div>

          <Field label="Formula Editor">
            <textarea
              value={config.calculatedColumns ?? ""}
              onChange={(e) => set("calculatedColumns", e.target.value)}
              rows={5}
              placeholder={"total = price * qty\nnet_amount = total - discount"}
              className="input resize-none font-mono text-xs leading-relaxed bg-[#F4F0E8]"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────
// Join Config Panel (Advanced Blending & Fuzzy Match)
// ──────────────────────────────────────────────

function JoinConfigPanel({
  config,
  set,
  availableColumns = [],
}: {
  config: ConfigState;
  set: (k: keyof ConfigState, v: unknown) => void;
  availableColumns?: string[];
}) {
  const [lakehouseTables, setLakehouseTables] = useState<Array<{ layer: string; name: string; full: string }>>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [useCustomSource, setUseCustomSource] = useState(false);

  // Fetch tables from Lakehouse
  useEffect(() => {
    let mounted = true;
    async function loadTables() {
      setLoadingTables(true);
      try {
        const res = await authFetch("/api/lakehouse/tables");
        if (res.ok) {
          const data = await res.json();
          if (mounted && Array.isArray(data)) {
            const list = data.map((t: any) => ({
              layer: (t.layer || "bronze").toLowerCase(),
              name: t.name,
              full: `${(t.layer || "bronze").toLowerCase()}.${t.name}`,
            }));
            setLakehouseTables(list);
          }
        }
      } catch (err) {
        console.error("Error loading lakehouse tables:", err);
      } finally {
        if (mounted) setLoadingTables(false);
      }
    }
    loadTables();
    return () => {
      mounted = false;
    };
  }, []);

  const mappings: JoinKeyMapping[] = useMemo(() => {
    if (config.joinKeyMappings && config.joinKeyMappings.length > 0) {
      return config.joinKeyMappings;
    }
    if (config.leftKeys && config.leftKeys.length > 0) {
      const right = config.rightKeys || config.leftKeys;
      return config.leftKeys.map((lk, idx) => ({
        leftKey: lk,
        rightKey: right[idx] || lk,
      }));
    }
    if (config.joinKey) {
      return [{ leftKey: config.joinKey, rightKey: config.joinKey }];
    }
    return [{ leftKey: "", rightKey: "" }];
  }, [config.joinKeyMappings, config.leftKeys, config.rightKeys, config.joinKey]);

  const updateMappings = (newMappings: JoinKeyMapping[]) => {
    const leftKeys = newMappings.map((m) => m.leftKey.trim()).filter(Boolean);
    const rightKeys = newMappings.map((m) => m.rightKey.trim()).filter(Boolean);
    set("joinKeyMappings", newMappings);
    set("leftKeys", leftKeys);
    set("rightKeys", rightKeys);
    set("joinKey", leftKeys[0] || "");
  };

  const addMappingRow = () => {
    updateMappings([...mappings, { leftKey: "", rightKey: "" }]);
  };

  const removeMappingRow = (index: number) => {
    if (mappings.length <= 1) {
      updateMappings([{ leftKey: "", rightKey: "" }]);
      return;
    }
    const next = mappings.filter((_, i) => i !== index);
    updateMappings(next);
  };

  const updateMappingRow = (index: number, patch: Partial<JoinKeyMapping>) => {
    const next = mappings.map((item, i) => (i === index ? { ...item, ...patch } : item));
    updateMappings(next);
  };

  const joinTypes = [
    { value: "INNER", label: "INNER", desc: "Baris cocok di kedua tabel" },
    { value: "LEFT", label: "LEFT", desc: "Semua baris kiri + cocok kanan" },
    { value: "RIGHT", label: "RIGHT", desc: "Semua baris kanan + cocok kiri" },
    { value: "FULL", label: "FULL", desc: "Semua baris kedua tabel" },
    { value: "LEFT_ANTI", label: "ANTI (LEFT)", desc: "Baris kiri tanpa kecocokan kanan" },
    { value: "RIGHT_ANTI", label: "ANTI (RIGHT)", desc: "Baris kanan tanpa kecocokan kiri" },
  ];

  const currentJoinType = config.joinType || "INNER";
  const fuzzyThresholdPct = Math.round((config.fuzzyThreshold ?? 0.75) * 100);

  return (
    <div className="space-y-4">
      {/* ── 1. Join Type Selection ── */}
      <Field label="Tipe Penggabungan (Join Type)">
        <div className="grid grid-cols-3 gap-2">
          {joinTypes.map((jt) => {
            const isSelected = currentJoinType === jt.value;
            return (
              <button
                key={jt.value}
                type="button"
                onClick={() => set("joinType", jt.value)}
                className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                  isSelected
                    ? "border-[#0D5C46] bg-[#E6F2EE] text-[#0D5C46]"
                    : "border-[#EAE5DA] bg-white text-[#57534A] hover:border-[#0D5C46]"
                }`}
              >
                <div className="text-xs font-bold">{jt.label}</div>
                <div className="text-[10px] opacity-75 line-clamp-1">{jt.desc}</div>
              </button>
            );
          })}
        </div>
      </Field>

      {/* ── 2. Target Table Source ── */}
      <Field
        label="Tabel Target / Sumber Kedua"
        helper="Pilih tabel dari Lakehouse atau gunakan nama tabel/urutan langkah kustom"
      >
        <div className="space-y-2">
          {!useCustomSource ? (
            <div className="flex gap-2">
              <select
                value={config.joinSource ?? ""}
                onChange={(e) => {
                  if (e.target.value === "__custom__") {
                    setUseCustomSource(true);
                  } else {
                    set("joinSource", e.target.value);
                  }
                }}
                className="input select text-xs flex-1"
              >
                <option value="">-- Pilih Tabel Lakehouse --</option>
                {lakehouseTables.map((t) => (
                  <option key={t.full} value={t.full}>
                    {t.layer.toUpperCase()} • {t.name}
                  </option>
                ))}
                <option value="__custom__">✏️ Masukkan manual (nama tabel / step #)...</option>
              </select>
              <button
                type="button"
                onClick={() => setUseCustomSource(true)}
                className="btn btn-secondary text-xs px-2"
                title="Input manual"
              >
                Manual
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={config.joinSource ?? ""}
                onChange={(e) => set("joinSource", e.target.value)}
                placeholder="misal: silver.customers atau 1 (step order)"
                className="input text-xs flex-1 font-mono"
              />
              <button
                type="button"
                onClick={() => setUseCustomSource(false)}
                className="btn btn-secondary text-xs px-2"
              >
                Pilih Tabel
              </button>
            </div>
          )}
        </div>
      </Field>

      {/* ── 3. Multi-Key Mapping ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-[#1C1B18] flex items-center gap-1.5">
            <span>Kunci Penggabungan (Join Keys)</span>
            <span className="text-[10px] text-[#6E685C]">({mappings.length} kunci)</span>
          </label>
          <button
            type="button"
            onClick={addMappingRow}
            className="text-[11px] text-[#0D5C46] font-medium hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12} /> Tambah Kunci
          </button>
        </div>

        <div className="space-y-2">
          {mappings.map((m, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 p-2 rounded-lg bg-white border border-[#EAE5DA]"
            >
              <div className="flex-1">
                <input
                  list="join-left-cols"
                  value={m.leftKey}
                  onChange={(e) => updateMappingRow(idx, { leftKey: e.target.value })}
                  placeholder="Kolom tabel kiri..."
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <span className="text-xs font-bold text-[#0D5C46]">=</span>
              <div className="flex-1">
                <input
                  value={m.rightKey}
                  onChange={(e) => updateMappingRow(idx, { rightKey: e.target.value })}
                  placeholder="Kolom tabel kanan..."
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => removeMappingRow(idx)}
                className="p-1 rounded text-[#6E685C] hover:text-[#B42318] transition-colors cursor-pointer"
                title="Hapus baris kunci"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <datalist id="join-left-cols">
          {availableColumns.map((col) => (
            <option key={col} value={col} />
          ))}
        </datalist>
      </div>

      {/* ── 4. Fuzzy Matching Card (Typo-Tolerant) ── */}
      <div className="p-3 rounded-lg border border-[#EAD096] bg-[#FCF5E3]/70 space-y-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={!!config.fuzzyMatch}
              onChange={(e) => set("fuzzyMatch", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs font-semibold text-[#8F5B14]">
              Fuzzy Matching (Pencocokan Cerdas Teks / Typo)
            </span>
          </label>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#EAD096] text-[#8F5B14] font-mono">
            difflib
          </span>
        </div>

        {config.fuzzyMatch && (
          <div className="space-y-3 pt-2 border-t border-[#EAD096]">
            <p className="text-[11px] text-[#57534A] leading-relaxed">
              Mencocokkan baris meskipun ada perbedaan penulisan, singkatan, atau typo (misal: <em>&ldquo;PT Indofood CBP Sukses&rdquo;</em> vs <em>&ldquo;PT. Indofood&rdquo;</em>).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#6E685C] block mb-0.5">Kolom Teks Kiri</label>
                <input
                  list="join-left-cols"
                  value={config.fuzzyLeftKey ?? mappings[0]?.leftKey ?? ""}
                  onChange={(e) => set("fuzzyLeftKey", e.target.value)}
                  placeholder="e.g. vendor_name"
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#6E685C] block mb-0.5">Kolom Teks Kanan</label>
                <input
                  value={config.fuzzyRightKey ?? mappings[0]?.rightKey ?? ""}
                  onChange={(e) => set("fuzzyRightKey", e.target.value)}
                  placeholder="e.g. official_name"
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#57534A]">Tingkat Kesamaan (Threshold):</span>
                <span className="font-mono text-[#0D5C46] font-bold">{fuzzyThresholdPct}%</span>
              </div>
              <input
                type="range"
                min="60"
                max="95"
                step="1"
                value={fuzzyThresholdPct}
                onChange={(e) => set("fuzzyThreshold", parseInt(e.target.value) / 100)}
                className="w-full accent-[#0D5C46] cursor-pointer"
              />
              <div className="flex justify-between text-[9px] text-[#6E685C]">
                <span>60% (Lebih Longgar)</span>
                <span>75% (Rekomendasi)</span>
                <span>95% (Ketat)</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────
// Config Panel per step type
// ──────────────────────────────────────────────

function ConfigPanel({
  node,
  config,
  onChange,
  onDelete,
  availableColumns = [],
}: {
  node: PipelineNode;
  config: ConfigState;
  onChange: (patch: ConfigState) => void;
  onDelete: () => void;
  availableColumns?: string[];
}) {
  const info = STEP_TYPES.find((s) => s.type === node.type)!;

  const set = (k: keyof ConfigState, v: unknown) => onChange({ [k]: v });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm text-[#1C1B18] flex items-center gap-2">
          <span className="w-6 h-6 rounded flex items-center justify-center bg-[#E6F2EE] text-[#0D5C46]">
            <StepIcon type={node.type} size={14} />
          </span>
          {info.label} Config
        </h3>
        <button
          onClick={onDelete}
          className="text-xs px-2.5 py-1 rounded-md bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2] border border-[#FECDCA] transition-all cursor-pointer"
        >
          Remove
        </button>
      </div>

      <div className="text-[10px] uppercase tracking-wider font-medium text-[#6E685C]">
        Step #{node.order}
      </div>

      {/* ── SOURCE ── */}
      {node.type === "SOURCE" && (
        <Field label="Source ID" helper="Data source ID to load from">
          <input
            value={config.sourceId ?? ""}
            onChange={(e) => set("sourceId", e.target.value)}
            placeholder="e.g. 1"
            className="input"
          />
        </Field>
      )}

      {/* ── CLEAN ── */}
      {node.type === "CLEAN" && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.stripWhitespace ?? true}
              onChange={(e) => set("stripWhitespace", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-[#57534A]">Hapus Spasi Berlebih (Strip Whitespace)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.deduplicate ?? true}
              onChange={(e) => set("deduplicate", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-[#57534A]">Hapus Duplikat (Deduplicate)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.fillNulls ?? false}
              onChange={(e) => set("fillNulls", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-[#57534A]">Isi Nilai Kosong (Fill Nulls)</span>
          </label>
          {config.fillNulls && (
            <Field label="Nilai Pengganti Null">
              <input
                value={config.fillNullsValue ?? ""}
                onChange={(e) => set("fillNullsValue", e.target.value)}
                placeholder="e.g. 0 atau N/A"
                className="input"
              />
            </Field>
          )}
        </div>
      )}

      {/* ── VALIDATE ── */}
      {node.type === "VALIDATE" && (
        <div className="space-y-3">
          <Field label="Aturan Validasi" helper="Format: kolom:tipe (misal: age:int, email:string)">
            <textarea
              value={config.validationRules ?? ""}
              onChange={(e) => set("validationRules", e.target.value)}
              rows={3}
              placeholder={"age:int\nemail:string\nprice:float"}
              className="input resize-none font-mono text-xs"
            />
          </Field>
          <Field label="Mode Penanganan">
            <select
              value={config.validationMode ?? "flag"}
              onChange={(e) => set("validationMode", e.target.value)}
              className="input"
            >
              <option value="flag">🏷️ Flag — add _validation_issues column</option>
              <option value="drop">🗑️ Drop — remove invalid rows</option>
            </select>
          </Field>
        </div>
      )}

      {/* ── TRANSFORM ── */}
      {node.type === "TRANSFORM" && (
        <TransformConfigPanel
          config={config}
          set={set}
          availableColumns={availableColumns}
        />
      )}

      {/* ── JOIN (Visual Builder & Fuzzy Match) ── */}
      {node.type === "JOIN" && (
        <JoinConfigPanel
          config={config}
          set={set}
          availableColumns={availableColumns}
        />
      )}

      {/* ── FILTER ── */}
      {node.type === "FILTER" && (
        <Field label="Filter Condition" helper="SQL-like WHERE clause (e.g. status = 'active' AND age > 18)">
          <textarea
            value={config.filterCondition ?? ""}
            onChange={(e) => set("filterCondition", e.target.value)}
            rows={3}
            placeholder={"status = 'active' AND age > 18"}
            className="input resize-none"
          />
        </Field>
      )}

      {/* ── CATEGORIZE ── */}
      {node.type === "CATEGORIZE" && (
        <div className="space-y-3">
          <Field label="Field to Categorize" helper="Column name">
            <input
              value={config.categorizeField ?? ""}
              onChange={(e) => set("categorizeField", e.target.value)}
              placeholder="e.g. amount"
              className="input"
            />
          </Field>
          <Field label="Categories" helper="One per line: label: condition (e.g. Low: amount < 100)">
            <textarea
              value={config.categories ?? ""}
              onChange={(e) => set("categories", e.target.value)}
              rows={4}
              placeholder={"Low: amount < 100\nMedium: amount >= 100 AND amount < 1000\nHigh: amount >= 1000"}
              className="input resize-none"
            />
          </Field>
        </div>
      )}

      {/* ── AGGREGATE ── */}
      {node.type === "AGGREGATE" && (
        <div className="space-y-3">
          <Field label="Group By" helper="Comma-separated columns">
            <input
              value={config.groupBy ?? ""}
              onChange={(e) => set("groupBy", e.target.value)}
              placeholder="e.g. region, category"
              className="input"
            />
          </Field>
          <Field label="Aggregations" helper="One per line: alias = FUNCTION(column) (e.g. total = SUM(amount))">
            <textarea
              value={config.aggregations ?? ""}
              onChange={(e) => set("aggregations", e.target.value)}
              rows={4}
              placeholder={"total = SUM(amount)\ncount = COUNT(*)\navg_price = AVG(price)"}
              className="input resize-none"
            />
          </Field>
        </div>
      )}

      {/* ── SORT ── */}
      {node.type === "SORT" && (
        <div className="space-y-3">
          <Field label="Sort Field">
            <input
              value={config.sortField ?? ""}
              onChange={(e) => set("sortField", e.target.value)}
              placeholder="e.g. created_at"
              className="input"
            />
          </Field>
          <Field label="Direction">
            <select
              value={config.sortDirection ?? "ASC"}
              onChange={(e) => set("sortDirection", e.target.value)}
              className="input"
            >
              <option value="ASC">Ascending (A→Z)</option>
              <option value="DESC">Descending (Z→A)</option>
            </select>
          </Field>
        </div>
      )}

      {/* ── PIVOT ── */}
      {node.type === "PIVOT" && (
        <div className="space-y-3">
          <Field label="Row Field" helper="Column for pivot rows">
            <input
              value={config.pivotRows ?? ""}
              onChange={(e) => set("pivotRows", e.target.value)}
              placeholder="e.g. product"
              className="input"
            />
          </Field>
          <Field label="Column Field" helper="Column for pivot columns">
            <input
              value={config.pivotColumns ?? ""}
              onChange={(e) => set("pivotColumns", e.target.value)}
              placeholder="e.g. month"
              className="input"
            />
          </Field>
          <Field label="Value Field" helper="Column for pivot values">
            <input
              value={config.pivotValues ?? ""}
              onChange={(e) => set("pivotValues", e.target.value)}
              placeholder="e.g. revenue"
              className="input"
            />
          </Field>
        </div>
      )}

      {/* ── ANOMALY_DETECT ── */}
      {node.type === "ANOMALY_DETECT" && (
        <div className="space-y-3">
          <Field label="Target Columns" helper="Comma-separated numeric columns (leave empty for all numeric columns)">
            <input
              value={config.anomalyColumns ?? ""}
              onChange={(e) => set("anomalyColumns", e.target.value)}
              placeholder="e.g. amount, price, quantity"
              className="input"
            />
          </Field>
          <Field label="Contamination Threshold" helper="Expected anomaly ratio (0.01 = 1%, 0.05 = 5%)">
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="0.20"
              value={config.anomalyContamination ?? 0.05}
              onChange={(e) => set("anomalyContamination", parseFloat(e.target.value) || 0.05)}
              className="input"
            />
          </Field>
          <div className="p-2.5 rounded-lg bg-[#FCF5E3] border border-[#EAD096] text-[11px] text-[#8F5B14]">
            ℹ️ Disematkan kolom <code className="font-mono">_anomaly_score</code> (0-1) dan <code className="font-mono">_anomaly_label</code> (NORMAL/ANOMALY) menggunakan algoritma <strong>IsolationForest</strong> ML.
          </div>
        </div>
      )}

      {/* ── OUTPUT ── */}
      {node.type === "OUTPUT" && (
        <div className="space-y-3">
          <Field label="Output Layer">
            <select
              value={config.outputLayer ?? "SILVER"}
              onChange={(e) => set("outputLayer", e.target.value)}
              className="input"
            >
              <option value="SILVER">Silver — Cleaned data</option>
              <option value="BRONZE">Bronze — Enriched data</option>
              <option value="GOLD">Gold — Aggregated KPIs</option>
            </select>
          </Field>
          {(config.outputLayer ?? "SILVER") === "GOLD" && (
            <div className="bg-[#FCF5E3] border border-[#EAD096] rounded-lg px-3 py-2 flex items-start gap-2">
              <span className="text-sm shrink-0 leading-4">⚠️</span>
              <span className="text-[11px] text-[#8F5B14] leading-relaxed">
                Output ke GOLD memerlukan AGGREGATE, JOIN, atau PIVOT step sebelumnya. Pastikan sudah ditambahkan!
              </span>
            </div>
          )}
          <Field label="Output Table Name" helper="Name for the resulting lakehouse table">
            <input
              value={config.outputTable ?? ""}
              onChange={(e) => set("outputTable", e.target.value)}
              placeholder="e.g. clean_orders"
              className="input"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────
// Small UI primitives
// ──────────────────────────────────────────────

function Field({ label, helper, children }: { label: string; helper?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-[#57534A]">{label}</label>
      {children}
      {helper && <p className="text-[10px] text-[#6E685C]">{helper}</p>}
    </div>
  );
}

function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer group">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="rounded border-[#DDD6C7] bg-white text-[#0D5C46] focus:ring-[#0D5C46]/30"
      />
      <span className="text-xs text-[#57534A] group-hover:text-[#1C1B18] transition-colors">{label}</span>
    </label>
  );
}

// ──────────────────────────────────────────────
// Layout — same CSS shared across subcomponents
// ──────────────────────────────────────────────

const inputClass =
  "w-full px-3 py-2 rounded-lg bg-white border border-[#DDD6C7] text-[#1C1B18] text-xs placeholder:text-[#6E685C] focus:outline-none focus:border-[#0D5C46] transition-colors";

/* inject a scoped style block for the input class used throughout */
function Styles() {
  return (
    <style>{`
      @keyframes fadeIn {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .input {
        width: 100%;
        padding: 8px 12px;
        border-radius: 8px;
        background: #FFFFFF;
        border: 1px solid #DDD6C7;
        color: #1C1B18;
        font-size: 12px;
      }
      .input::placeholder { color: #6E685C; }
      .input:focus { outline: none; border-color: #0D5C46; }
      select.input { appearance: none; }
    `}</style>
  );
}

// ──────────────────────────────────────────────
// MAIN PAGE
// ──────────────────────────────────────────────

function NewPipelineContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Pre-fill from query params (e.g. from source card "Create Pipeline" button)
  const prefilledSourceId = searchParams.get("sourceId") || "";
  const prefilledSourceName = searchParams.get("sourceName") || "";
  // Pre-fill from lakehouse detail page
  const prefilledSourceTable = searchParams.get("sourceTable") || "";
  const prefilledSourceLayer = (searchParams.get("sourceLayer") || "").toUpperCase(); // BRONZE | SILVER | GOLD
  const prefilledTargetLayer = searchParams.get("targetLayer")?.toUpperCase() || "";

  const displaySource = prefilledSourceName || prefilledSourceTable;
  const hasLakehouseSource = !!(prefilledSourceTable && prefilledSourceLayer);

  const [name, setName] = useState(displaySource ? `${displaySource} Pipeline` : "");
  const [description, setDescription] = useState("");
  const [sourceId, setSourceId] = useState(prefilledSourceId);
  const [nodes, setNodes] = useState<PipelineNode[]>(() => {
    // Auto-add SOURCE and OUTPUT nodes when coming from a data source card
    if (prefilledSourceId) {
      const sourceNode: PipelineNode = {
        id: randomId(),
        type: "SOURCE",
        order: 1,
        config: { sourceId: prefilledSourceId },
      };
      let tblName = prefilledSourceName.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_clean";
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;
      const outputNode: PipelineNode = {
        id: randomId(),
        type: "OUTPUT",
        order: 2,
        config: { outputLayer: "SILVER", outputTable: tblName },
      };
      return [sourceNode, outputNode];
    }
    return [];
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showTemplates, setShowTemplates] = useState(true);

  // ── Simple Mode State ──
  const [mode, setMode] = useState<"simple" | "advanced">("simple");
  const [simpleStep, setSimpleStep] = useState<1 | 2 | 3>(1);
  const [selectedGoal, setSelectedGoal] = useState<SimpleGoalId | null>(null);
  const [selectedSource, setSelectedSource] = useState<SimpleSource | null>(null);
  const [sources, setSources] = useState<any[]>([]);
  const [lakehouseTables, setLakehouseTables] = useState<any[]>([]);
  const [simpleRunning, setSimpleRunning] = useState(false);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);

  // Auto-fill source from query params when in simple mode
  const simpleSourceName = selectedSource?.name || "";
  const simplePipelineName = simpleSourceName && selectedGoal
    ? `${simpleSourceName} - ${SIMPLE_GOALS.find(g => g.id === selectedGoal)?.title || ""}`
    : simpleSourceName
      ? `${simpleSourceName} Pipeline`
      : "";

  // Fetch sources & lakehouse tables unconditionally
  useEffect(() => {
    async function fetchData() {
      try {
        const [srcRes, lhRes] = await Promise.all([
          authFetch("/api/sources"),
          authFetch("/api/lakehouse/tables"),
        ]);
        if (srcRes.ok) {
          const srcData = await srcRes.json();
          if (Array.isArray(srcData)) setSources(srcData);
        }
        if (lhRes.ok) {
          const lhData = await lhRes.json();
          if (Array.isArray(lhData)) setLakehouseTables(lhData);
        }
      } catch {}
    }
    fetchData();
  }, []);

  // Auto-fetch columns for availableColumns
  useEffect(() => {
    const sourceNode = nodes.find((n) => n.type === "SOURCE");
    const srcId = sourceNode?.config?.sourceId || sourceId;
    const srcTable = (sourceNode?.config as any)?.sourceTable || prefilledSourceTable;

    if (srcId) {
      authFetch(`/api/sources/${srcId}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.preview?.columns && Array.isArray(data.preview.columns)) {
            setAvailableColumns(data.preview.columns);
          }
        })
        .catch(() => {});
    } else if (srcTable) {
      const tbl = lakehouseTables.find(
        (t) => t.tableName?.toLowerCase() === srcTable?.toLowerCase()
      );
      if (tbl?.schema) {
        try {
          const parsed = typeof tbl.schema === "string" ? JSON.parse(tbl.schema) : tbl.schema;
          if (Array.isArray(parsed)) {
            setAvailableColumns(parsed.map((c: any) => (typeof c === "string" ? c : c.name)));
          }
        } catch {}
      }
    }
  }, [nodes, sourceId, prefilledSourceTable, lakehouseTables]);

  // Auto-select source from query params in simple mode
  useEffect(() => {
    if (mode !== "simple") return;
    if (selectedSource) return; // already selected
    if (prefilledSourceId && prefilledSourceName) {
      setSelectedSource({
        type: "datasource",
        id: Number(prefilledSourceId),
        name: prefilledSourceName,
        rows: 0,
        sourceId: Number(prefilledSourceId),
      });
    } else if (hasLakehouseSource) {
      setSelectedSource({
        type: "lakehouse",
        id: prefilledSourceTable,
        name: prefilledSourceTable,
        rows: 0,
        layer: prefilledSourceLayer,
        tableName: prefilledSourceTable,
      });
    }
  }, [mode, prefilledSourceId, prefilledSourceName, hasLakehouseSource, prefilledSourceTable, prefilledSourceLayer, selectedSource]);

  // Handle simple mode run: POST pipeline → POST run → redirect
  const handleSimpleRun = useCallback(async () => {
    if (!selectedSource || !selectedGoal) return;
    setSimpleRunning(true);
    setError("");

    const goal = SIMPLE_GOALS.find(g => g.id === selectedGoal);
    if (!goal) return;

    try {
      const sourceName = selectedSource.name;
      let tblName = sourceName.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;

      const steps = goal.steps.map((stepType, i) => {
        const baseConfig = { ...defaultConfig[stepType] };
        const goalConfig = goal.autoConfig[stepType] || {};

        if (stepType === "SOURCE") {
          if (selectedSource.type === "datasource") {
            baseConfig.sourceId = String(selectedSource.sourceId ?? selectedSource.id);
          } else {
            (baseConfig as any).sourceTable = selectedSource.tableName || selectedSource.name;
            (baseConfig as any).sourceLayer = selectedSource.layer || "BRONZE";
          }
        }

        if (stepType === "OUTPUT") {
          (baseConfig as any).outputLayer = goal.outputLayer;
          (baseConfig as any).outputTable = tblName;
        }

        return {
          type: stepType,
          order: i + 1,
          config: JSON.stringify({ ...baseConfig, ...goalConfig }),
          inputLayer: stepType === "SOURCE" ? goal.outputLayer : null,
          outputLayer: stepType === "OUTPUT" ? goal.outputLayer : null,
          outputTable: stepType === "OUTPUT" ? tblName : null,
        };
      });

      const body = {
        name: simplePipelineName || `${sourceName} - ${goal.title}`,
        description: null,
        sourceId: selectedSource.type === "datasource" ? Number(selectedSource.sourceId ?? selectedSource.id) : null,
        steps,
      };

      // 1. Create pipeline
      const createRes = await authFetch("/api/pipelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!createRes.ok) {
        const errData = await createRes.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to create pipeline");
      }

      const pipeline = await createRes.json();

      // 2. Run pipeline
      const runRes = await authFetch(`/api/pipelines/${pipeline.id}/run`, {
        method: "POST",
      });

      if (!runRes.ok) {
        // Pipeline created but run failed — redirect to detail anyway
        router.push(`/pipelines/${pipeline.id}?run=failed`);
        return;
      }

      // 3. Redirect to detail with success
      router.push(`/pipelines/${pipeline.id}?success=true`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Pipeline failed");
      setSimpleRunning(false);
    }
  }, [selectedSource, selectedGoal, simplePipelineName, router]);

  const canvasRef = useRef<HTMLDivElement>(null);

  // ── Pipeline Templates ──
  type TemplateName = "quick-clean" | "raw-bronze" | "aggregation" | "full-etl" | "medallion" | "join-enrich" | "gold-monthly" | "gold-top10" | "gold-status" | "gold-kpi" | "ml-anomaly" | "custom";

  interface TemplateStep {
    type: StepType;
    overrides?: Record<string, any>;
  }

  const TEMPLATES: { id: TemplateName; icon: string; label: string; desc: string; steps: TemplateStep[] }[] = [
    {
      id: "raw-bronze",
      icon: "🟤",
      label: "Raw → Bronze",
      desc: "Simpan data mentah ke Bronze layer — tanpa transformasi",
      steps: [{ type: "SOURCE" }, { type: "OUTPUT", overrides: { outputLayer: "BRONZE" } }],
    },
    {
      id: "quick-clean",
      icon: "🧹",
      label: "Quick Clean → Silver",
      desc: "Bersihin CSV: hapus duplikat, trim spasi, fill null → simpan ke Silver",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "OUTPUT", overrides: { outputLayer: "SILVER" } }],
    },
    {
      id: "aggregation",
      icon: "📊",
      label: "Aggregation → Gold",
      desc: "Group by + hitung total, rata-rata, count → simpan ke Gold",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "AGGREGATE" }, { type: "OUTPUT", overrides: { outputLayer: "GOLD" } }],
    },
    {
      id: "medallion",
      icon: "🏅",
      label: "Full Medallion",
      desc: "Bronze (raw) → Silver (clean) → Gold (aggregate) — 3 layer pipeline lengkap",
      steps: [
        { type: "SOURCE" },
        { type: "OUTPUT", overrides: { outputLayer: "BRONZE" } },
        { type: "CLEAN" },
        { type: "OUTPUT", overrides: { outputLayer: "SILVER" } },
        { type: "AGGREGATE" },
        { type: "OUTPUT", overrides: { outputLayer: "GOLD" } },
      ],
    },
    {
      id: "full-etl",
      icon: "🔄",
      label: "Full ETL → Silver",
      desc: "Pipeline lengkap: clean → validate → transform → filter → simpan ke Silver",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "VALIDATE" }, { type: "TRANSFORM" }, { type: "FILTER" }, { type: "OUTPUT", overrides: { outputLayer: "SILVER" } }],
    },
    {
      id: "join-enrich",
      icon: "🔗",
      label: "Join & Enrich → Silver",
      desc: "Gabung 2 tabel lalu transform hasilnya → simpan ke Silver",
      steps: [{ type: "SOURCE" }, { type: "JOIN" }, { type: "TRANSFORM" }, { type: "OUTPUT", overrides: { outputLayer: "SILVER" } }],
    },
    {
      id: "gold-monthly",
      icon: "📅",
      label: "Monthly Rollup → Gold",
      desc: "Agregat per bulan: total, rata-rata, count transaksi → Gold",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "AGGREGATE", overrides: { groupBy: "month", aggregations: "total = SUM(amount)\ncount = COUNT(*)\navg = AVG(amount)" } }, { type: "OUTPUT", overrides: { outputLayer: "GOLD" } }],
    },
    {
      id: "gold-top10",
      icon: "🏆",
      label: "Top 10 → Gold",
      desc: "Top 10 by amount: GROUP BY + ORDER BY DESC LIMIT 10 → Gold",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "AGGREGATE" }, { type: "SORT", overrides: { sortDirection: "DESC" } }, { type: "FILTER", overrides: { filterCondition: "LIMIT 10" } }, { type: "OUTPUT", overrides: { outputLayer: "GOLD" } }],
    },
    {
      id: "gold-status",
      icon: "📊",
      label: "Status Breakdown → Gold",
      desc: "Breakdown per status/kategori: COUNT + SUM per group → Gold",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "CATEGORIZE" }, { type: "AGGREGATE" }, { type: "OUTPUT", overrides: { outputLayer: "GOLD" } }],
    },
    {
      id: "gold-kpi",
      icon: "📈",
      label: "KPI Summary → Gold",
      desc: "Satu tabel ringkasan: MIN, MAX, AVG, SUM, COUNT semua metrik → Gold",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "AGGREGATE", overrides: { aggregations: "min = MIN(amount)\nmax = MAX(amount)\navg = AVG(amount)\nsum = SUM(amount)\ncount = COUNT(*)" } }, { type: "OUTPUT", overrides: { outputLayer: "GOLD" } }],
    },
    {
      id: "ml-anomaly",
      icon: "🚨",
      label: "ML Anomaly Detection",
      desc: "Deteksi anomali/outlier berbasis IsolationForest ML → Silver",
      steps: [{ type: "SOURCE" }, { type: "CLEAN" }, { type: "ANOMALY_DETECT" }, { type: "OUTPUT", overrides: { outputLayer: "SILVER" } }],
    },
  ];

  const handleTemplateClick = useCallback(
    (tpl: typeof TEMPLATES[number] | null) => {
      setShowTemplates(false);
      if (!tpl) return; // custom — keep current nodes (or empty)

      const srcId = prefilledSourceId || sourceId;
      let tblName = (prefilledSourceTable || prefilledSourceName).toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
      // PostgreSQL doesn't allow table names starting with digits
      if (/^[0-9]/.test(tblName)) tblName = "t_" + tblName;

      const newNodes: PipelineNode[] = tpl.steps.map((step, i) => ({
        id: randomId(),
        type: step.type,
        order: i + 1,
        config: {
          ...defaultConfig[step.type],
          ...(step.type === "SOURCE" && srcId ? { sourceId: srcId } : {}),
          ...(step.type === "SOURCE" && hasLakehouseSource ? { sourceTable: prefilledSourceTable, sourceLayer: prefilledSourceLayer } : {}),
          ...(step.type === "OUTPUT" ? { outputLayer: step.overrides?.outputLayer || "SILVER", outputTable: tblName + (step.overrides?.outputLayer ? "_" + step.overrides.outputLayer.toLowerCase() : "") } : {}),
          ...(step.overrides || {}),
        },
      }));
      setNodes(newNodes);
      setSelectedId(null);
    },
    [prefilledSourceId, prefilledSourceName, prefilledSourceTable, sourceId],
  );

  // ── Add node from toolbox ──
  const addNode = useCallback(
    (type: StepType) => {
      const newNode: PipelineNode = {
        id: randomId(),
        type,
        order: nodes.length + 1,
        config: { ...defaultConfig[type] },
      };
      const updated = [...nodes, newNode];
      setNodes(updated);
      setSelectedId(newNode.id);
    },
    [nodes],
  );

  // ── Move node up/down ──
  const moveNode = useCallback(
    (id: string, direction: "up" | "down") => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === id);
        if (idx < 0) return prev;
        const target = direction === "up" ? idx - 1 : idx + 1;
        if (target < 0 || target >= prev.length) return prev;
        const swapped = [...prev];
        [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
        return swapped.map((n, i) => ({ ...n, order: i + 1 }));
      });
    },
    [],
  );

  // ── Update config for selected node ──
  const updateConfig = useCallback(
    (patch: ConfigState) => {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === selectedId ? { ...n, config: { ...n.config, ...patch } } : n,
        ),
      );
    },
    [selectedId],
  );

  // ── Delete node ──
  const deleteNode = useCallback(
    (id: string) => {
      setNodes((prev) => {
        const filtered = prev.filter((n) => n.id !== id);
        return filtered.map((n, i) => ({ ...n, order: i + 1 }));
      });
      if (selectedId === id) setSelectedId(null);
    },
    [selectedId],
  );

  // ── Save pipeline ──
  const handleSave = async () => {
    if (!name.trim()) {
      setError("Pipeline name is required");
      return;
    }
    if (nodes.length === 0) {
      setError("Add at least one step");
      return;
    }

    // Client-side Gold layer validation
    for (const node of nodes) {
      if (node.type === "OUTPUT" && (node.config as ConfigState).outputLayer === "GOLD") {
        const hasPrecedingTransform = nodes.some(
          (n) => (n.type === "AGGREGATE" || n.type === "JOIN" || n.type === "PIVOT") && n.order < node.order
        );
        if (!hasPrecedingTransform) {
          setError("OUTPUT to GOLD layer requires a preceding AGGREGATE, JOIN, or PIVOT step. Add one before the OUTPUT step.");
          setSaving(false);
          return;
        }
      }
    }

    setSaving(true);
    setError("");

    try {
      const steps = nodes.map((n) => ({
        type: n.type,
        order: n.order,
        config: JSON.stringify(n.config),
        inputLayer: n.type === "SOURCE" ? (n.config as ConfigState).outputLayer || "SILVER" : null,
        outputLayer: n.type === "OUTPUT" ? (n.config as ConfigState).outputLayer || "SILVER" : null,
        outputTable: n.type === "OUTPUT" ? (n.config as ConfigState).outputTable || null : null,
      }));

      const body = {
        name: name.trim(),
        description: description.trim() || null,
        sourceId: sourceId ? Number(sourceId) : null,
        steps,
      };

      const res = await authFetch("/api/pipelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      router.push(`/pipelines/${data.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  // ── Selected node ──
  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  return (
    <div className="h-screen flex flex-col bg-[#FAF8F5] text-[#1C1B18]">
      <Styles />

      {/* === STUDIO TOP BAR === */}
      <StudioHeaderBar
        onBack={() => router.push("/pipelines")}
        backLabel="Back"
        title="Pipeline Designer"
        centerSlot={
          <div className="inline-flex p-0.5 rounded-lg bg-[#F4F0E8] border border-[#EAE5DA]">
            <button
              type="button"
              onClick={() => { setMode("simple"); setSimpleStep(1); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "simple"
                  ? "bg-[#0D5C46] text-white shadow-xs"
                  : "text-[#57534A] hover:text-[#1C1B18]"
              }`}
            >
              <Compass size={13} />
              <span>Simple</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("advanced")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                mode === "advanced"
                  ? "bg-[#0D5C46] text-white shadow-xs"
                  : "text-[#57534A] hover:text-[#1C1B18]"
              }`}
            >
              <Settings size={13} />
              <span>Advanced</span>
            </button>
          </div>
        }
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {error && (
              <span className="text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] px-2.5 py-1 rounded-md text-xs font-medium">
                {error}
              </span>
            )}
            {mode === "advanced" && (
              <>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Pipeline name..."
                  className="w-48 px-3 py-1.5 rounded-lg bg-white border border-[#DDD6C7] text-[#1C1B18] text-sm placeholder:text-[#6E685C] focus:outline-none focus:border-[#0D5C46] transition-colors"
                />
                <input
                  value={sourceId}
                  onChange={(e) => setSourceId(e.target.value)}
                  placeholder="Source ID"
                  className="w-28 px-3 py-1.5 rounded-lg bg-white border border-[#DDD6C7] text-[#1C1B18] text-sm placeholder:text-[#6E685C] focus:outline-none focus:border-[#0D5C46] transition-colors"
                />
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-[#0D5C46] text-white text-sm font-semibold hover:bg-[#127358] disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Save size={14} />
                  <span>{saving ? "Saving..." : "Save Pipeline"}</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {/* === BODY === */}
      {mode === "simple" ? (
        /* ── SIMPLE MODE: Goal-Based Wizard ── */
        <div className="flex-1 overflow-y-auto flex flex-col items-center py-8 px-6 studio-canvas">
          {/* Step indicator */}
          <div className="flex items-center gap-0 mb-10">
            {[
              { num: 1, label: "Pilih Data" },
              { num: 2, label: "Pilih Tujuan" },
              { num: 3, label: "Review & Jalan" },
            ].map((s, idx) => (
              <div key={s.num} className="flex items-center gap-0">
                <button
                  onClick={() => s.num < simpleStep ? setSimpleStep(s.num as 1 | 2 | 3) : undefined}
                  className="flex items-center gap-2 group"
                  style={{ cursor: s.num < simpleStep ? "pointer" : "default" }}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                      simpleStep === s.num
                        ? "bg-[#0D5C46] text-white shadow-xs"
                        : simpleStep > s.num
                        ? "bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]"
                        : "bg-white text-[#6E685C] border border-[#DDD6C7]"
                    }`}
                  >
                    {simpleStep > s.num ? "✓" : s.num}
                  </div>
                  <span
                    className={`text-xs transition-colors ${
                      simpleStep === s.num
                        ? "text-[#0D5C46] font-bold"
                        : simpleStep > s.num
                        ? "text-[#57534A] font-medium"
                        : "text-[#6E685C]"
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {idx < 2 && (
                  <div
                    className={`w-12 h-0.5 mx-2 transition-colors ${
                      simpleStep > idx + 1 ? "bg-[#0D5C46]" : "bg-[#DDD6C7]"
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          {/* ── Step 1: Pilih Data ── */}
          {simpleStep === 1 && (
            <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
              <div className="text-center space-y-2 mb-6">
                <h2
                  className="text-2xl font-medium text-[#1C1B18]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Pilih Sumber Data
                </h2>
                <p className="text-[#57534A] text-sm">
                  Pilih data yang ingin Anda olah. Bisa dari file upload atau tabel lakehouse.
                </p>
              </div>

              {/* Data Sources */}
              {sources.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[#57534A] uppercase tracking-wider flex items-center gap-2">
                    <Database size={15} className="text-[#0D5C46]" />
                    Data Sources
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {sources.map((src) => (
                      <button
                        key={`src-${src.id}`}
                        onClick={() => {
                          setSelectedSource({
                            type: "datasource",
                            id: src.id,
                            name: src.name,
                            rows: src.rowsCount || 0,
                            sourceId: src.id,
                          });
                          setSimpleStep(2);
                        }}
                        className="text-left p-4 rounded-xl bg-white border border-[#EAE5DA] hover:border-[#0D5C46] hover:shadow-md transition-all group cursor-pointer shadow-xs"
                      >
                        <div className="flex items-start justify-between mb-2">
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#E6F2EE] text-[#0D5C46]">
                            <FileText size={16} />
                          </span>
                          <span className="bg-[#F4F0E8] text-[#57534A] border border-[#EAE5DA] text-[10px] font-semibold px-2 py-0.5 rounded-full">
                            CSV
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors">
                          {src.name}
                        </p>
                        <p className="text-xs text-[#6E685C] mt-1">
                          {src.rowsCount != null ? `${src.rowsCount} baris` : ""}
                          {src.columnsCount != null ? ` • ${src.columnsCount} kolom` : ""}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Lakehouse Tables */}
              {lakehouseTables.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[#57534A] uppercase tracking-wider mt-6 flex items-center gap-2">
                    <Layers size={15} className="text-[#0D5C46]" />
                    Lakehouse Tables
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {lakehouseTables.map((tbl) => {
                      const layer = (tbl.layer || "SILVER").toUpperCase() as MedallionTier;
                      const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;

                      return (
                        <button
                          key={`lh-${tbl.id}`}
                          onClick={() => {
                            setSelectedSource({
                              type: "lakehouse",
                              id: tbl.id,
                              name: tbl.tableName || tbl.displayName,
                              rows: tbl.rowsCount || 0,
                              layer: layer,
                              tableName: tbl.tableName,
                            });
                            setSimpleStep(2);
                          }}
                          className="text-left p-4 rounded-xl bg-white border border-[#EAE5DA] hover:border-[#0D5C46] hover:shadow-md transition-all group cursor-pointer shadow-xs"
                        >
                          <div className="flex items-start justify-between mb-2">
                            <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#E6F2EE] text-[#0D5C46]">
                              <Database size={16} />
                            </span>
                            <span
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                              style={{
                                background: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                            >
                              {layer}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors">
                            {tbl.displayName || tbl.tableName}
                          </p>
                          <p className="text-xs text-[#6E685C] mt-1">
                            {tbl.rowsCount != null ? `${tbl.rowsCount} baris` : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {sources.length === 0 && lakehouseTables.length === 0 && (
                <div className="text-center py-12 space-y-3 bg-white rounded-xl border border-[#EAE5DA] p-8">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-[#E6F2EE] text-[#0D5C46] mx-auto mb-2">
                    <Database size={24} />
                  </div>
                  <p className="text-[#57534A] text-sm font-medium">Belum ada data tersedia.</p>
                  <p className="text-[#6E685C] text-xs">
                    Upload CSV terlebih dahulu di halaman{" "}
                    <span className="text-[#0D5C46] font-semibold">Data Sources</span>.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: Pilih Tujuan ── */}
          {simpleStep === 2 && (
            <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
              <div className="text-center space-y-2 mb-6">
                <h2
                  className="text-2xl font-medium text-[#1C1B18]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Apa yang Ingin Dilakukan?
                </h2>
                <p className="text-[#57534A] text-sm">
                  Pilih tujuan pengolahan data. Pipeline akan otomatis dibuat sesuai pilihan Anda.
                </p>
                {selectedSource && (
                  <p className="text-[#6E685C] text-xs mt-1">
                    📥 Data: <span className="font-semibold text-[#1C1B18]">{selectedSource.name}</span>
                    {selectedSource.rows > 0 && (
                      <span className="ml-1">({selectedSource.rows} baris)</span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {SIMPLE_GOALS.map((goal) => (
                  <button
                    key={goal.id}
                    onClick={() => {
                      setSelectedGoal(goal.id);
                      setSimpleStep(3);
                    }}
                    className="text-left p-5 rounded-xl bg-white border border-[#EAE5DA] hover:border-[#0D5C46] hover:shadow-md transition-all group cursor-pointer shadow-xs"
                  >
                    <div className="w-11 h-11 rounded-lg flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] mb-3">
                      <GoalIcon goalId={goal.id} size={22} />
                    </div>
                    <p className="text-sm font-bold text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors">
                      {goal.title}
                    </p>
                    <p className="text-xs text-[#57534A] mt-1 leading-relaxed">
                      &ldquo;{goal.question}&rdquo;
                    </p>
                    <div className="mt-3 p-2.5 bg-[#FAF8F5] border border-[#EAE5DA] rounded-lg">
                      <p className="text-[10px] font-medium text-[#6E685C]">
                        {goal.previewLabel}
                      </p>
                      <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                        {goal.steps.map((st, i) => {
                          const si = STEP_TYPES.find((s) => s.type === st);
                          return (
                            <span key={i} className="flex items-center gap-0.5">
                              {i > 0 && <span className="text-[#6E685C] text-[9px]">→</span>}
                              <span className="inline-flex items-center gap-1 bg-white text-[#57534A] text-[10px] px-1.5 py-0.5 rounded border border-[#EAE5DA]">
                                <StepIcon type={st} size={10} className="text-[#0D5C46]" />
                                <span>{si?.label}</span>
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="text-center pt-4">
                <button
                  onClick={() => setSimpleStep(1)}
                  className="text-sm text-[#57534A] hover:text-[#1C1B18] transition-colors cursor-pointer"
                >
                  ← Kembali pilih data
                </button>
              </div>
            </div>
          )}

          {/* ── Step 3: Review & Jalan ── */}
          {simpleStep === 3 && selectedSource && selectedGoal && (() => {
            const goal = SIMPLE_GOALS.find(g => g.id === selectedGoal)!;
            const tblName = selectedSource.name.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_result";
            const displayTbl = /^[0-9]/.test(tblName) ? "t_" + tblName : tblName;

            return (
              <div className="w-full max-w-2xl space-y-6" style={{ animation: "fadeIn 0.3s ease" }}>
                <div className="text-center space-y-2 mb-4">
                  <h2
                    className="text-2xl font-medium text-[#1C1B18]"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    Review & Jalan
                  </h2>
                  <p className="text-[#57534A] text-sm">
                    Tinjau pipeline yang akan otomatis dibuat. Klik <strong className="text-[#0D5C46]">Jalankan</strong> untuk langsung memproses data.
                  </p>
                </div>

                {/* Pipeline flow preview */}
                <div className="bg-white border border-[#EAE5DA] rounded-2xl p-6 shadow-xs space-y-0">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E685C] mb-4">
                    Ringkasan Pipeline
                  </h3>

                  <div className="flex flex-col items-center gap-0">
                    {goal.steps.map((st, i) => {
                      const si = STEP_TYPES.find(s => s.type === st)!;
                      const isOutput = st === "OUTPUT";
                      const layer = goal.outputLayer as MedallionTier;
                      const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;

                      // Build step description
                      let desc = "";
                      if (st === "SOURCE") {
                        desc = `${selectedSource.name}${selectedSource.rows > 0 ? ` (${selectedSource.rows} baris)` : ""}`;
                      } else if (st === "CLEAN") {
                        const cc = goal.autoConfig.CLEAN || {};
                        const parts: string[] = [];
                        if (cc.deduplicate) parts.push("hapus duplikat");
                        if (cc.fillNulls) parts.push("isi kosong");
                        if (cc.stripWhitespace) parts.push("trim spasi");
                        desc = parts.length > 0 ? `Bersihkan: ${parts.join(", ")}` : "Bersihkan data";
                      } else if (st === "VALIDATE") {
                        desc = "Validasi: flag baris error";
                      } else if (st === "AGGREGATE") {
                        const ac = goal.autoConfig.AGGREGATE || {};
                        desc = `Agregat${(ac as any).groupBy ? ` per ${(ac as any).groupBy}` : ""}`;
                      } else if (st === "OUTPUT") {
                        desc = `${layer}: ${displayTbl}`;
                      }

                      return (
                        <div key={i} className="flex flex-col items-center w-full max-w-xs">
                          {i > 0 && (
                            <div className="flex flex-col items-center">
                              <div className="w-0.5 h-4 bg-[#DDD6C7]" />
                              <div className="w-3 h-3 rounded-full bg-white border border-[#0D5C46] flex items-center justify-center">
                                <span className="text-[#0D5C46] text-[6px]">▼</span>
                              </div>
                              <div className="w-0.5 h-2 bg-[#DDD6C7]" />
                            </div>
                          )}

                          <StudioStepCard
                            className="w-full"
                            tier={isOutput ? layer : undefined}
                            header={
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-base">{si.icon}</span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-[#1C1B18]">{si.label}</p>
                                  <p className="text-[11px] text-[#6E685C] truncate">{desc}</p>
                                </div>
                              </div>
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Pipeline name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#57534A]">
                    Nama Pipeline
                  </label>
                  <input
                    value={simplePipelineName}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DDD6C7] text-[#1C1B18] text-sm"
                  />
                  <p className="text-[11px] text-[#6E685C]">
                    Nama otomatis dari sumber data & tujuan. Bisa diedit di Advanced Mode.
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col items-center gap-3 pt-2">
                  <button
                    onClick={handleSimpleRun}
                    disabled={simpleRunning}
                    className="px-8 py-3 rounded-xl bg-[#0D5C46] hover:bg-[#127358] text-white text-sm font-semibold disabled:opacity-50 transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    {simpleRunning ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Menjalankan Pipeline...</span>
                      </>
                    ) : (
                      <>
                        <Play size={16} className="fill-current" />
                        <span>Jalankan Pipeline</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setSimpleStep(2)}
                      className="text-sm text-[#57534A] hover:text-[#1C1B18] transition-colors cursor-pointer"
                    >
                      ← Kembali
                    </button>
                    <span className="text-[#C7BFA9]">•</span>
                    <button
                      onClick={() => setMode("advanced")}
                      className="text-sm text-[#0D5C46] font-medium hover:underline transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings size={14} />
                      <span>Buka di Advanced Mode</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* ── ADVANCED MODE: 3-column Studio Canvas ── */
        <div className="flex-1 flex overflow-hidden">
        {/* ── LEFT SIDEBAR: Toolbox (only when editing, not during template picker) ── */}
        {!showTemplates && (
        <aside className="w-56 shrink-0 border-r border-[#EAE5DA] bg-[#FAF8F5] overflow-y-auto p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[#1C1B18] mb-3 flex items-center gap-1.5">
            <Wrench size={13} className="text-[#0D5C46]" />
            <span>Step Toolbox</span>
          </h3>
          <p className="text-[11px] text-[#6E685C] -mt-2 mb-3">
            Click a step type to add it to your pipeline
          </p>
          {STEP_TYPES.map((step, i) => (
            <div key={step.type}>
              {step.type === "OUTPUT" && i > 0 && (
                <div className="my-2 border-t border-[#EAE5DA]" />
              )}
              <button
                onClick={() => addNode(step.type)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white border border-[#EAE5DA] hover:bg-[#E6F2EE] hover:border-[#0D5C46] transition-all text-left group cursor-pointer shadow-2xs"
              >
                <span className="w-6 h-6 rounded flex items-center justify-center bg-[#F4F0E8] border border-[#EAE5DA] text-[#0D5C46] shrink-0 group-hover:bg-white group-hover:border-[#BCE3D6] transition-colors">
                  <StepIcon type={step.type} size={13} />
                </span>
                <span className="text-xs font-medium text-[#57534A] group-hover:text-[#0D5C46] transition-colors">
                  {step.label}
                </span>
              </button>
            </div>
          ))}
        </aside>
        )}

        {/* ── CENTER: Dotted Light Studio Canvas ── */}
        <main className="flex-1 overflow-y-auto p-6 studio-canvas" ref={canvasRef}>
          {/* Template picker */}
          {showTemplates && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-5 py-4">
              <div className="space-y-2">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] mx-auto mb-2">
                  <LayoutGrid size={22} />
                </div>
                <h2
                  className="text-2xl font-medium text-[#1C1B18]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Pilih Template Pipeline
                </h2>
                <p className="text-sm text-[#57534A] max-w-sm mx-auto">
                  Pilih template di bawah atau klik <span className="text-[#0D5C46] font-semibold">Custom</span> untuk bikin dari nol
                </p>
                {prefilledSourceId && (
                  <p className="text-xs text-[#6E685C]">
                    Source: <span className="font-mono text-[#1C1B18]">{prefilledSourceName}</span>
                  </p>
                )}
                {hasLakehouseSource && (
                  <p className="text-xs text-[#6E685C]">
                    Lakehouse: <span className="font-mono text-[#1C1B18]">{prefilledSourceTable}</span>
                    <span
                      className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded border"
                      style={
                        prefilledSourceLayer === "BRONZE"
                          ? { background: MEDALLION_BADGE_STYLES.BRONZE.bg, color: MEDALLION_BADGE_STYLES.BRONZE.text, borderColor: MEDALLION_BADGE_STYLES.BRONZE.border }
                          : prefilledSourceLayer === "SILVER"
                          ? { background: MEDALLION_BADGE_STYLES.SILVER.bg, color: MEDALLION_BADGE_STYLES.SILVER.text, borderColor: MEDALLION_BADGE_STYLES.SILVER.border }
                          : { background: MEDALLION_BADGE_STYLES.GOLD.bg, color: MEDALLION_BADGE_STYLES.GOLD.text, borderColor: MEDALLION_BADGE_STYLES.GOLD.border }
                      }
                    >
                      {prefilledSourceLayer}
                    </span>
                    {prefilledTargetLayer && (
                      <span className="ml-1">
                        →{" "}
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded border"
                          style={
                            prefilledTargetLayer === "GOLD"
                              ? { background: MEDALLION_BADGE_STYLES.GOLD.bg, color: MEDALLION_BADGE_STYLES.GOLD.text, borderColor: MEDALLION_BADGE_STYLES.GOLD.border }
                              : { background: MEDALLION_BADGE_STYLES.SILVER.bg, color: MEDALLION_BADGE_STYLES.SILVER.text, borderColor: MEDALLION_BADGE_STYLES.SILVER.border }
                          }
                        >
                          {prefilledTargetLayer}
                        </span>
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-w-3xl w-full">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => handleTemplateClick(tpl)}
                    className="text-left p-4 rounded-xl bg-white border border-[#EAE5DA] hover:border-[#0D5C46] hover:shadow-md transition-all group cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] shrink-0">
                        <TemplateIcon templateId={tpl.id} size={16} />
                      </span>
                      <div>
                        <p className="font-bold text-xs text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors">
                          {tpl.label}
                        </p>
                        <p className="text-[10px] uppercase tracking-wider text-[#6E685C]">
                          {tpl.steps.length} steps
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#57534A] leading-relaxed line-clamp-2">{tpl.desc}</p>
                    <div className="mt-2.5 flex items-center gap-1 flex-wrap">
                      {tpl.steps.map((s, i) => (
                        <span key={i} className="bg-[#F4F0E8] border border-[#EAE5DA] text-[#57534A] text-[9px] font-mono px-1.5 py-0.5 rounded">
                          {s.type}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}

                {/* Custom / from scratch */}
                <button
                  onClick={() => handleTemplateClick(null)}
                  className="text-left p-4 rounded-xl bg-white/90 border border-dashed border-[#C7BFA9] hover:bg-[#E6F2EE]/40 hover:border-[#0D5C46] transition-all group md:col-span-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] shrink-0">
                      <PenTool size={18} />
                    </div>
                    <div>
                      <p className="font-bold text-xs text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors">
                        Custom Pipeline
                      </p>
                      <p className="text-[11px] text-[#6E685C]">
                        Mulai dari canvas kosong, tambah step manual dari toolbox
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Nodes canvas (when template hidden) */}
          {!showTemplates && nodes.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] mx-auto">
                <LayoutGrid size={28} />
              </div>
              <h3 className="text-lg font-semibold text-[#1C1B18]">Empty Canvas</h3>
              <p className="text-sm text-[#57534A] max-w-xs">
                Click a step type from the toolbox <span className="text-[#0D5C46] font-medium">on the left</span> to start building your pipeline.
              </p>
              <button
                onClick={() => setShowTemplates(true)}
                className="px-4 py-2 rounded-xl text-sm bg-white border border-[#DDD6C7] text-[#57534A] hover:border-[#0D5C46] hover:text-[#0D5C46] transition-all cursor-pointer"
              >
                ← Back to Templates
              </button>
            </div>
          )}

          {!showTemplates && nodes.length > 0 && (
            <div className="flex flex-col items-center gap-3 py-2">
              {/* Reset to templates link */}
              <button
                onClick={() => setShowTemplates(true)}
                className="text-xs text-[#6E685C] hover:text-[#0D5C46] transition-colors flex items-center gap-1 cursor-pointer"
              >
                ← Pilih template lain
              </button>
              {nodes.map((node, idx) => {
                const info = STEP_TYPES.find((s) => s.type === node.type)!;
                const isSelected = node.id === selectedId;
                const isOutput = node.type === "OUTPUT";
                const rawLayer = (node.config as ConfigState).outputLayer;
                const tier: MedallionTier | undefined =
                  isOutput && (rawLayer === "BRONZE" || rawLayer === "SILVER" || rawLayer === "GOLD")
                    ? rawLayer
                    : undefined;

                const activeConfigEntries = Object.entries(node.config).filter(
                  ([, v]) => v !== undefined && v !== null && v !== "" && v !== false
                );

                return (
                  <div key={node.id} className="flex flex-col items-center w-full max-w-md">
                    {/* Connecting line above (except first) */}
                    {idx > 0 && (
                      <div className="flex flex-col items-center gap-0.5 mb-2">
                        <div className="w-0.5 h-4 bg-[#C7BFA9]" />
                        <div className="w-3.5 h-3.5 rounded-full bg-white border border-[#0D5C46] flex items-center justify-center">
                          <span className="text-[#0D5C46] text-[6px]">▼</span>
                        </div>
                        <div className="w-0.5 h-2 bg-[#C7BFA9]" />
                      </div>
                    )}

                    {/* Node card using StudioStepCard */}
                    <StudioStepCard
                      selected={isSelected}
                      tier={tier}
                      onClick={() => setSelectedId(isSelected ? null : node.id)}
                      className="w-full group"
                      header={
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#E6F2EE] border border-[#BCE3D6] text-[#0D5C46] shrink-0">
                            <StepIcon type={node.type} size={15} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1C1B18] truncate">{info.label}</p>
                            <p className="text-[10px] text-[#6E685C] font-mono">
                              Step #{node.order}
                            </p>
                          </div>
                        </div>
                      }
                      actions={
                        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveNode(node.id, "up");
                            }}
                            disabled={idx === 0}
                            className="p-1 rounded-md text-[#57534A] hover:text-[#1C1B18] hover:bg-[#F4F0E8] disabled:opacity-30 disabled:cursor-not-allowed text-xs cursor-pointer"
                            title="Move up"
                          >
                            ▲
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              moveNode(node.id, "down");
                            }}
                            disabled={idx === nodes.length - 1}
                            className="p-1 rounded-md text-[#57534A] hover:text-[#1C1B18] hover:bg-[#F4F0E8] disabled:opacity-30 disabled:cursor-not-allowed text-xs cursor-pointer"
                            title="Move down"
                          >
                            ▼
                          </button>
                        </div>
                      }
                    >
                      {activeConfigEntries.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {activeConfigEntries.map(([k, v]) => {
                            const display = typeof v === "boolean" ? k : `${k}: ${String(v).slice(0, 30)}`;
                            return (
                              <span
                                key={k}
                                className="bg-[#F4F0E8] border border-[#EAE5DA] text-[#57534A] text-[10px] font-mono px-1.5 py-0.5 rounded truncate max-w-44"
                              >
                                {display}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#6E685C]">Klik untuk konfigurasi langkah ini</span>
                      )}
                    </StudioStepCard>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* ── RIGHT PANEL: Inspector / Step Config (#FAF8F5) ── */}
        <aside className="w-80 lg:w-96 shrink-0 border-l border-[#EAE5DA] bg-[#FAF8F5] overflow-y-auto p-4">
          {selectedNode ? (
            <ConfigPanel
              node={selectedNode}
              config={selectedNode.config as ConfigState}
              onChange={updateConfig}
              onDelete={() => deleteNode(selectedNode.id)}
              availableColumns={availableColumns}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
              <div className="text-3xl">⚙️</div>
              <div>
                <h3 className="text-sm font-bold text-[#1C1B18]">Pipeline Builder</h3>
                <p className="text-xs text-[#6E685C] mt-1">
                  Click any step to edit its configuration here.
                </p>
              </div>

              {/* Pipeline summary */}
              {nodes.length > 0 && (
                <div className="w-full rounded-xl p-4 space-y-3 bg-white border border-[#EAE5DA] shadow-xs text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#6E685C]">Pipeline Steps</span>
                    <span className="text-lg font-bold text-[#0D5C46]">{nodes.length}</span>
                  </div>

                  {/* Layer summary — show all OUTPUT layers */}
                  {nodes.filter(n => n.type === "OUTPUT").length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] uppercase tracking-wider text-[#6E685C]">Output Layers</span>
                      <div className="flex flex-wrap gap-1.5">
                        {nodes.filter(n => n.type === "OUTPUT").map((n, i) => {
                          const layer = ((n.config as ConfigState).outputLayer || "SILVER") as MedallionTier;
                          const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;
                          const tbl = (n.config as ConfigState).outputTable;
                          return (
                            <div
                              key={i}
                              style={{ background: badge.bg, borderColor: badge.border }}
                              className="border rounded-lg px-2.5 py-1.5 min-w-0"
                            >
                              <span style={{ color: badge.text }} className="text-[10px] font-bold uppercase tracking-wider">
                                {layer}
                              </span>
                              {tbl && <span className="text-[10px] text-[#57534A] ml-1 truncate block font-mono">{tbl}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Step mini-list */}
                  <div className="space-y-1.5 pt-1 border-t border-[#EFECE4]">
                    {nodes.map((n, i) => {
                      const info = STEP_TYPES.find(s => s.type === n.type)!;
                      return (
                        <div key={n.id} className="flex items-center gap-2 text-xs">
                          <span>{info.icon}</span>
                          <span className="text-[#57534A] truncate flex-1">{info.label}</span>
                          <span className="text-[#6E685C] font-mono text-[10px]">#{i + 1}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}

export default function NewPipelinePage() {
  return (
    <Suspense fallback={<div className="h-screen bg-[#FAF8F5] flex items-center justify-center"><div className="text-[#6E685C] text-sm">Loading...</div></div>}>
      <NewPipelineContent />
    </Suspense>
  );
}
