import { splitColumnTokens } from "@/lib/ai/viz/column-match";
import type { ColumnEvidence, Evidence } from "./evidence";

/** Step 2: decide the job of every column, with a reason the user can read. */

export type ColumnRole = "time" | "device" | "metric" | "context" | "skip";
export type SkipReason = "empty" | "constant" | "repeat" | "clock";

export interface ColumnPlan {
  source: string;
  /** column name in the prepared table */
  name: string;
  role: ColumnRole;
  label: string;
  unit?: string;
  /** "delta": the meter reading is turned into use per reading */
  transform?: "delta";
  scale?: number;
  aggregation?: "SUM" | "AVG";
  /** 0-100; the highest ones get the charts */
  importance: number;
  skip?: SkipReason;
}

export interface AnalysisPlan {
  /** true when the table has a timeline with measurements, so the analyst can prepare it */
  measurable: boolean;
  timeColumn?: string;
  deviceColumn?: string;
  spanHours?: number;
  columns: ColumnPlan[];
}

const NEAR_CONSTANT_SHARE = 0.98;

/** Names as they come from devices, often without separators, in plain Indonesian. */
const GLOSSARY: [RegExp, string][] = [
  [/fuel_?used|fuel_?consum\w*|konsumsi_?bbm/i, "BBM terpakai"],
  [/fuel_?level|level_?bbm/i, "Level BBM"],
  [/flow_?meter_?volume_?total|flow_?volume/i, "Volume flowmeter"],
  [/engine_?rpm|rpm_?engine/i, "RPM mesin"],
  [/(engine|running|run)_?hours?|hour_?meter|jam_?mesin/i, "Jam mesin"],
  [/(total_?)?distance|odometer|jarak/i, "Jarak tempuh"],
  [/ext(ernal)?_?power_?volt(age)?/i, "Tegangan daya eksternal"],
  [/batt(ery)?_?volt(age)?/i, "Tegangan baterai"],
  [/wind_?speed/i, "Kecepatan angin"],
  [/^speed$|kecepatan/i, "Kecepatan"],
  [/altitude/i, "Ketinggian"],
  [/temp(erature)?|suhu/i, "Suhu"],
  [/humid(ity)?|kelembap\w*/i, "Kelembapan"],
  [/pressure|tekanan/i, "Tekanan"],
  [/kwh|energy|energi/i, "Energi"],
];

const IMPORTANCE: [RegExp, number][] = [
  [/fuel|bbm|solar|kwh|energ|produk?si|production/i, 25],
  [/wind|angin|altitude|volt|tegangan|battery|baterai|signal|rssi/i, -20],
  [/rpm|temp|suhu|press|tekanan/i, 12],
  [/level|distance|jarak|odo/i, 10],
  [/speed|kecepatan|humid|lembap/i, 6],
];

// The average of 359 and 1 degree is not 180 degrees, so directions are never charted.
const DIRECTION_RE = /(course|heading|bearing|azimuth|direction|arah)/i;
const TECHNICAL_RE = /(satellite|sat_?count|firmware|hardware|software|version|sequence|channel|carrier|beam|accuracy|hdop|gateway|packet)/i;

const slug = (text: string) =>
  text.normalize("NFD").replace(/[^\w\s]/g, "").trim().toLowerCase().replace(/\s+/g, "_").replace(/_+/g, "_");

/** "flowmeterfuelused1_l" -> "BBM terpakai 1" */
export function readableLabel(name: string): string {
  const number = /(\d+)(?:_[a-z]+\d?)?$/i.exec(name)?.[1];
  const known = GLOSSARY.find(([re]) => re.test(name))?.[1];
  if (known) return number ? `${known} ${number}` : known;
  const words = splitColumnTokens(name).join(" ");
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}

function measure(col: ColumnEvidence, evidence: Evidence): { unit?: string; scale?: number } {
  const { name } = col;
  if (col.clock === "seconds") return { unit: "jam", scale: 1 / 3600 };
  const km = evidence.distanceKmFactor[name];
  if (km) return { unit: "km", scale: km === 1 ? undefined : km };
  // Supply voltages of devices are far below 1000 V; such readings are in millivolt.
  if (/batt\w*volt|power_?volt/i.test(name)) return col.min! > 1000 ? { unit: "V", scale: 0.001 } : { unit: "V" };
  if (/rpm/i.test(name)) return { unit: "rpm" };
  if (/(_l|_liter|_litre)$/i.test(name)) return { unit: "L" };
  if (/kwh/i.test(name)) return { unit: "kWh" };
  if (/_km$/i.test(name)) return { unit: "km" };
  if (/_m3$/i.test(name)) return { unit: "m3" };
  if (/level_?mm$|_mm$/i.test(name)) return { unit: "mm" };
  return {};
}

function importanceOf(col: ColumnEvidence, topic: string[]): number {
  let score = col.counter ? 55 : 40;
  for (const [re, points] of IMPORTANCE) {
    if (re.test(col.name)) {
      score += points;
      break;
    }
  }
  // "Fuel Consumption.xlsx" says what the user wants to see.
  if (topic.some((word) => col.name.toLowerCase().includes(word))) score += 20;
  return score;
}

export function buildPlan(evidence: Evidence, datasetName: string): AnalysisPlan {
  const { timeColumn, deviceColumn, relations } = evidence;
  const topic = splitColumnTokens(datasetName).filter((w) => w.length >= 4 && !/^(data|copy|dummy|file|sheet|report|laporan|total)$/.test(w));
  const repeats = new Set(relations.filter((r) => r.kind === "repeat").map((r) => r.column));
  const inputs = new Set(relations.flatMap((r) => (r.kind === "difference" ? r.minus : [])));
  const measurable =
    Boolean(timeColumn) &&
    evidence.domain !== "TRANSACTION" &&
    (evidence.domain === "IOT_TELEMETRY" || evidence.columns.some((c) => c.counter));

  const taken = new Set<string>();
  const unique = (wanted: string) => {
    const base = wanted || "kolom";
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}_${n}`;
    taken.add(name.toLowerCase());
    return name;
  };
  // Columns that keep their name claim it first.
  const columns = evidence.columns.map((col): ColumnPlan => {
    const base = { source: col.name, name: col.name, label: readableLabel(col.name), importance: 0 };
    if (col.name === timeColumn) return { ...base, role: "time" };
    if (col.name === deviceColumn) return { ...base, role: "device" };
    if (col.kind === "empty") return { ...base, role: "skip", skip: "empty" };
    if (col.distinct <= 1) return { ...base, role: "skip", skip: "constant" };
    if (!measurable) return { ...base, role: "context" };
    if (col.clock === "epoch") return { ...base, role: "skip", skip: "clock" };
    if (repeats.has(col.name)) return { ...base, role: "skip", skip: "repeat" };
    if (col.topShare >= NEAR_CONSTANT_SHARE) return { ...base, role: "skip", skip: "constant" };
    const chartable =
      col.kind === "number" &&
      col.name !== evidence.latColumn &&
      col.name !== evidence.lngColumn &&
      !DIRECTION_RE.test(col.name) &&
      !TECHNICAL_RE.test(col.name) &&
      // A few whole numbers are a state or a code, not a measurement.
      !(col.integer && col.distinct <= 10 && !col.counter);
    if (!chartable) return { ...base, role: "context" };
    return {
      ...base,
      role: "metric",
      ...measure(col, evidence),
      ...(col.counter ? { transform: "delta" as const, aggregation: "SUM" as const } : { aggregation: "AVG" as const }),
      importance: Math.max(1, Math.min(100, importanceOf(col, topic) - (inputs.has(col.name) ? 60 : 0))),
    };
  });
  for (const c of columns) if (c.role !== "metric" && c.role !== "skip") c.name = unique(slug(c.name));
  for (const c of columns) {
    if (c.role !== "metric") continue;
    const [label, unit] = [slug(c.label), slug(c.unit ?? "")];
    // "jam_mesin", not "jam_mesin_jam"
    c.name = unique(unit && !label.split("_").includes(unit) ? `${label}_${unit}` : label);
  }
  return { measurable, timeColumn, deviceColumn, spanHours: evidence.spanHours, columns };
}

export const metricsByImportance = (plan: AnalysisPlan) =>
  plan.columns.filter((c) => c.role === "metric").sort(
    (a, b) => b.importance - a.importance || a.source.localeCompare(b.source, "id", { numeric: true })
  );

/** True when preparing a separate table gives charts something the cleaned table cannot. */
export function needsPreparedTable(plan: AnalysisPlan): boolean {
  if (!plan.measurable || metricsByImportance(plan).length === 0) return false;
  return plan.columns.some((c) => c.transform || c.scale) || plan.columns.filter((c) => c.role === "skip").length >= 3;
}
