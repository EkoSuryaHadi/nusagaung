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

export const STEP_TYPES = [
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

export type StepType = (typeof STEP_TYPES)[number]["type"];

export interface PipelineNode {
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

export const defaultConfig: Record<StepType, ConfigState> = {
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

export type SimpleGoalId = "clean" | "monthly-report" | "validate" | "dashboard-ready";

export interface SimpleGoal {
  id: SimpleGoalId;
  icon: string;
  title: string;
  question: string;
  steps: StepType[];
  outputLayer: string;
  autoConfig: Record<string, Record<string, unknown>>;
  previewLabel: string;
}

export const SIMPLE_GOALS: SimpleGoal[] = [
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

export interface SimpleSource {
  type: "datasource" | "lakehouse";
  id: number | string;
  name: string;
  rows: number;
  layer?: string;
  sourceId?: number;
  tableName?: string;
}

// ── Pipeline Templates ──
export type TemplateName = "quick-clean" | "raw-bronze" | "aggregation" | "full-etl" | "medallion" | "join-enrich" | "gold-monthly" | "gold-top10" | "gold-status" | "gold-kpi" | "ml-anomaly" | "custom";

export interface TemplateStep {
  type: StepType;
  overrides?: Record<string, any>;
}

export const TEMPLATES: { id: TemplateName; icon: string; label: string; desc: string; steps: TemplateStep[] }[] = [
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
