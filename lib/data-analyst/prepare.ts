import { parseTimestampMs } from "@/lib/data-quality";
import { RESET_SHARE, toNumber, type Evidence, type OrderedRows, type Row } from "./evidence";
import { metricsByImportance, type AnalysisPlan, type ColumnPlan } from "./plan";

/** Step 3: build the chart-ready rows and state what was found in them. */

export interface PreparedColumn {
  name: string;
  type: "TIMESTAMP" | "DOUBLE PRECISION" | "BOOLEAN" | "TEXT";
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Use per reading from a meter that shows a running total. The changes add up to
 * "last minus first", so a late packet that dips and recovers does not inflate the total.
 */
export function toDeltas(values: (number | null)[], starts: boolean[]): (number | null)[] {
  let previous: number | null = null;
  return values.map((value, i) => {
    if (starts[i]) previous = null;
    if (value === null) return null;
    const before = previous;
    if (before === null) {
      previous = value;
      return null;
    }
    if (value < before * RESET_SHARE) {
      // One stray low reading is a glitch: skip it. If the meter stays low, it restarted from zero.
      const next = starts[i + 1] ? undefined : values[i + 1];
      if (typeof next === "number" && next >= before) return null;
      previous = value;
      return value;
    }
    previous = value;
    return value - before;
  });
}

export function prepareRows(plan: AnalysisPlan, ordered: OrderedRows, evidence: Evidence): { columns: PreparedColumn[]; rows: Row[] } {
  const kept = plan.columns.filter((c) => c.role !== "skip");
  const kinds = new Map(evidence.columns.map((c) => [c.name, c.kind]));
  const typeOf = (c: ColumnPlan): PreparedColumn["type"] => {
    if (c.role === "time") return "TIMESTAMP";
    const kind = kinds.get(c.source);
    if (c.role === "device") return "TEXT";
    return kind === "number" ? "DOUBLE PRECISION" : kind === "boolean" ? "BOOLEAN" : kind === "date" ? "TIMESTAMP" : "TEXT";
  };
  const columns = kept.map((c) => ({ name: c.name, type: typeOf(c) }));
  const rows: Row[] = ordered.rows.map(() => ({}));
  kept.forEach((c, index) => {
    const { name, type } = columns[index];
    let values: unknown[];
    if (type === "TIMESTAMP") {
      values = ordered.rows.map((r) => {
        const ms = parseTimestampMs(toNumber(r[c.source]) ?? r[c.source]);
        return ms === null ? null : new Date(ms).toISOString().slice(0, 23);
      });
    } else if (type === "DOUBLE PRECISION") {
      const numbers = ordered.rows.map((r) => toNumber(r[c.source]));
      values = (c.transform === "delta" ? toDeltas(numbers, ordered.starts) : numbers).map((n) =>
        n === null ? null : round(n * (c.scale ?? 1))
      );
    } else {
      values = ordered.rows.map((r) => {
        const v = r[c.source];
        return v === null || v === undefined ? null : type === "BOOLEAN" ? v === true || v === "true" : String(v);
      });
    }
    values.forEach((v, i) => {
      rows[i][name] = v;
    });
  });
  // Oldest to newest, whatever the device.
  const time = kept.find((c) => c.role === "time")?.name;
  if (time) rows.sort((a, b) => String(a[time] ?? "").localeCompare(String(b[time] ?? "")));
  return { columns, rows };
}

const fmt = (n: number, digits = n >= 100 ? 0 : 1) => n.toLocaleString("id-ID", { maximumFractionDigits: digits });
const day = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const list = (names: string[], max = 3) =>
  names.slice(0, max).join(", ") + (names.length > max ? `, dan ${names.length - max} lainnya` : "");

/** An hour meter that runs on while every engine stands still does not measure engine work. */
function idleHours(plan: AnalysisPlan, rows: Row[]): { label: string; hours: number; total: number } | null {
  const meter = plan.columns.find((c) => c.role === "metric" && c.transform === "delta" && c.unit === "jam");
  const rpm = plan.columns.filter((c) => c.role === "metric" && c.unit === "rpm").map((c) => c.name);
  if (!meter || rpm.length === 0) return null;
  let hours = 0;
  let total = 0;
  for (const r of rows) {
    const v = r[meter.name];
    if (typeof v !== "number") continue;
    total += v;
    if (rpm.every((name) => r[name] === 0)) hours += v;
  }
  return hours > total * 0.2 ? { label: meter.label, hours, total } : null;
}

/** Plain-language results, each computed from the data. */
export function describeResults(plan: AnalysisPlan, evidence: Evidence, rows: Row[]): string[] {
  const time = plan.columns.find((c) => c.role === "time")?.name;
  const out: string[] = [];
  const dated = time ? rows.filter((r) => r[time]) : [];

  for (const c of metricsByImportance(plan).filter((m) => m.transform === "delta").slice(0, 2)) {
    const perDay = new Map<string, number>();
    let total = 0;
    for (const r of dated) {
      const v = r[c.name];
      if (typeof v !== "number") continue;
      total += v;
      const key = String(r[time!]).slice(0, 10);
      perDay.set(key, (perDay.get(key) ?? 0) + v);
    }
    const peak = [...perDay].sort((a, b) => b[1] - a[1])[0];
    const unit = c.unit ? ` ${c.unit}` : "";
    out.push(
      `**${c.label}: ${fmt(total)}${unit}**` +
        (peak && perDay.size > 1 ? `, tertinggi ${day(peak[0])} (${fmt(peak[1])}${unit})` : "")
    );
  }
  if (dated.length > 1) {
    out.push(`Data mencakup ${day(String(dated[0][time!]))} sampai ${day(String(dated[dated.length - 1][time!]))}`);
  }
  const idle = idleHours(plan, rows);
  if (idle) {
    out.push(`**Periksa ${idle.label}:** ${fmt(idle.hours)} dari ${fmt(idle.total)} jam tercatat saat RPM 0, jadi angka ini mungkin waktu perangkat menyala, bukan mesin bekerja`);
  }
  const { typicalGapMinutes: typical, longestGapMinutes: longest } = evidence;
  if (typical && longest && longest >= 60 && longest > typical * 10) {
    out.push(`Ada jeda tanpa data sampai ${fmt(longest / 60)} jam`);
  }
  return out;
}

/** What was changed on the way from the cleaned table, for users who want to check it. */
export function describeChanges(plan: AnalysisPlan, evidence: Evidence): string[] {
  const out: string[] = [];
  const skipped = (reason: string) => plan.columns.filter((c) => c.skip === reason).map((c) => c.source);
  const deltas = plan.columns.filter((c) => c.transform === "delta");
  if (deltas.length > 0) {
    out.push(`${deltas.length} kolom berisi angka meteran yang terus naik, jadi dihitung ulang menjadi pemakaian per pembacaan (${list(deltas.map((c) => c.source))})`);
  }
  for (const r of evidence.relations) {
    if (r.kind === "difference") out.push(`${r.column} sama dengan ${r.minus[0]} dikurangi ${r.minus[1]}, jadi ini pemakaian bersih`);
  }
  for (const c of plan.columns.filter((p) => p.scale)) {
    const from = c.unit === "jam" ? "detik" : c.unit === "km" ? "meter" : c.unit === "V" ? "milivolt" : "satuan asal";
    out.push(`${c.source} diubah dari ${from} ke ${c.unit}`);
  }
  const groups: [string, string][] = [
    ["empty", "kosong"],
    ["constant", "isinya selalu atau hampir selalu sama"],
    ["repeat", "mengulang kolom lain"],
    ["clock", "penanda waktu tambahan"],
  ];
  for (const [reason, text] of groups) {
    const names = skipped(reason);
    if (names.length > 0) out.push(`${names.length} kolom tidak dipakai karena ${text} (${list(names)})`);
  }
  return out;
}
