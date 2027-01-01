import { detectTableDomain, parseTimestampMs, type SchemaColumn, type TableDomain } from "@/lib/data-quality";
import { isDateLikeColumnName, isIdentifierOrCodeName, isSystemMetaColumn, isTemporalPartName } from "@/lib/ai/viz/column-match";

/**
 * Step 1 of the data analyst: measure what each column really contains.
 * Everything later (roles, units, charts) is decided from these numbers, not from guesses.
 */

export type Row = Record<string, unknown>;
export type ValueKind = "number" | "date" | "boolean" | "text" | "empty";

export interface ColumnEvidence {
  name: string;
  kind: ValueKind;
  distinct: number;
  /** share of the filled cells that hold the most common value */
  topShare: number;
  min?: number;
  max?: number;
  integer?: boolean;
  /** a meter reading that only climbs, e.g. an odometer */
  counter?: boolean;
  /** a clock: "epoch" = date as a number, "seconds" = running time in seconds */
  clock?: "epoch" | "seconds";
}

export type Relation =
  /** column = minus[0] - minus[1] */
  | { kind: "difference"; column: string; minus: [string, string] }
  /** column repeats `of` in another unit, or as its change per row */
  | { kind: "repeat"; column: string; of: string };

export interface Evidence {
  domain: TableDomain;
  rows: number;
  timeColumn?: string;
  deviceColumn?: string;
  latColumn?: string;
  lngColumn?: string;
  columns: ColumnEvidence[];
  relations: Relation[];
  /** counters that measure distance, with the factor that turns them into km */
  distanceKmFactor: Record<string, number>;
  spanHours?: number;
  typicalGapMinutes?: number;
  longestGapMinutes?: number;
}

export interface OrderedRows {
  /** rows sorted by device, then time */
  rows: Row[];
  times: (number | null)[];
  /** true where a row has no earlier row of the same device */
  starts: boolean[];
}

interface Series {
  col: ColumnEvidence;
  values: (number | null)[];
}

const MAX_COUNTERS = 14;
/** A lower reading than this share of the previous one means the meter restarted from zero. */
export const RESET_SHARE = 0.1;
// These rise and fall by nature; a steady climb in them is not consumption.
const GAUGE_NAME_RE = /(level|temp|suhu|press|tekanan|volt|tegangan|percent|persen|pct|rpm|speed|kecepatan|humid|lembap|signal|rssi)/i;
const DISTANCE_NAME_RE = /(distance|jarak|odo|mileage|kilomet)/i;

export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || typeof value === "boolean" || value instanceof Date) return null;
  // Prisma returns NUMERIC as a Decimal object and BIGINT as a bigint; both print as plain numbers.
  const text = String(value).trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function kindOf(type: string, values: unknown[]): ValueKind {
  if (values.length === 0) return "empty";
  if (/date|time/i.test(type) || values.every((v) => v instanceof Date)) return "date";
  if (/bool/i.test(type) || values.every((v) => typeof v === "boolean")) return "boolean";
  return values.every((v) => toNumber(v) !== null) ? "number" : "text";
}

const isEpoch = (n: number) => (n > 9.4e8 && n < 4.1e9) || (n > 9.4e11 && n < 4.1e12);

export function orderRows(rows: Row[], timeColumn?: string, deviceColumn?: string): OrderedRows {
  const items = rows.map((row, index) => ({
    row,
    index,
    device: deviceColumn ? String(row[deviceColumn] ?? "") : "",
    time: timeColumn ? parseTimestampMs(toNumber(row[timeColumn]) ?? row[timeColumn]) : null,
  }));
  items.sort((a, b) =>
    a.device !== b.device ? (a.device < b.device ? -1 : 1) : (a.time ?? 0) - (b.time ?? 0) || a.index - b.index
  );
  return {
    rows: items.map((i) => i.row),
    times: items.map((i) => i.time),
    starts: items.map((item, i) => i === 0 || items[i - 1].device !== item.device),
  };
}

function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function gatherEvidence(schema: SchemaColumn[], rawRows: Row[]): { evidence: Evidence; ordered: OrderedRows } {
  const cols = schema.filter((c) => !isSystemMetaColumn(c.name));
  const detected = detectTableDomain(cols);

  const columns: ColumnEvidence[] = cols.map(({ name, type }) => {
    const values = rawRows.map((r) => r[name]).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
    const counts = new Map<string, number>();
    for (const v of values) {
      const key = v instanceof Date ? v.toISOString() : String(v);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let top = 0;
    for (const n of counts.values()) top = Math.max(top, n);
    const out: ColumnEvidence = {
      name,
      kind: kindOf(type, values),
      distinct: counts.size,
      topShare: values.length ? top / values.length : 0,
    };
    if (out.kind === "number") {
      out.min = Infinity;
      out.max = -Infinity;
      out.integer = true;
      for (const v of values) {
        const n = toNumber(v)!;
        out.min = Math.min(out.min, n);
        out.max = Math.max(out.max, n);
        if (!Number.isInteger(n)) out.integer = false;
      }
      if (isEpoch(out.min) && isEpoch(out.max) && /(time|date|waktu|tanggal|^ts$|_ts$|_at$)/i.test(name)) out.clock = "epoch";
    }
    return out;
  });
  const byName = new Map(columns.map((c) => [c.name, c]));

  const dates = columns.filter((c) => c.kind === "date" && c.distinct > 1);
  const timeColumn =
    dates.find((c) => c.name === detected.timestampCol)?.name ??
    dates.find((c) => isDateLikeColumnName(c.name))?.name ??
    dates[0]?.name ??
    columns.find((c) => c.clock === "epoch" && c.distinct > 1)?.name;
  const device = detected.deviceCol ? byName.get(detected.deviceCol) : undefined;
  // One constant device needs no splitting; a different "device" on every row is not a device.
  const deviceColumn =
    device && device.kind !== "empty" && device.distinct > 1 && device.distinct <= rawRows.length / 3 ? device.name : undefined;
  const ordered = orderRows(rawRows, timeColumn, deviceColumn);
  const { rows, times, starts } = ordered;

  const evidence: Evidence = {
    domain: detected.domain,
    rows: rows.length,
    timeColumn,
    deviceColumn,
    columns,
    relations: [],
    distanceKmFactor: {},
  };
  const inRange = (c: ColumnEvidence | undefined, limit: number) =>
    c?.kind === "number" && c.min! >= -limit && c.max! <= limit ? c.name : undefined;
  evidence.latColumn = inRange(columns.find((c) => /^(lat|latitude|lintang)$/i.test(c.name)), 90);
  evidence.lngColumn = inRange(columns.find((c) => /^(lng|lon|long|longitude|bujur)$/i.test(c.name)), 180);
  if (!timeColumn) return { evidence, ordered };

  const gaps: number[] = [];
  let first = Infinity;
  let last = -Infinity;
  let elapsedSeconds = 0;
  times.forEach((t, i) => {
    if (t === null) return;
    first = Math.min(first, t);
    last = Math.max(last, t);
    const before = i > 0 ? times[i - 1] : null;
    if (starts[i] || before === null) return;
    gaps.push((t - before) / 60000);
    elapsedSeconds += (t - before) / 1000;
  });
  if (last > first) evidence.spanHours = (last - first) / 3600000;
  if (gaps.length > 0) {
    evidence.typicalGapMinutes = median(gaps);
    evidence.longestGapMinutes = gaps.reduce((m, g) => Math.max(m, g), 0);
  }
  if (detected.domain === "TRANSACTION") return { evidence, ordered };

  // Counters: nearly all movement is upward. A noisier climb only counts when it proves to be
  // one meter minus another, because noise of both meters ends up in the difference.
  const series = (name: string) => rows.map((r) => toNumber(r[name]));
  const counters: Series[] = [];
  const noisy: Series[] = [];
  for (const col of columns) {
    if (col.kind !== "number" || col.clock || col.name === timeColumn || col.name === deviceColumn) continue;
    if (col.distinct < 10 || col.min! < 0 || GAUGE_NAME_RE.test(col.name)) continue;
    if (isIdentifierOrCodeName(col.name) || isTemporalPartName(col.name)) continue;
    const values = series(col.name);
    let up = 0;
    let down = 0;
    let ones = 0;
    let steps = 0;
    let previous: number | null = null;
    values.forEach((v, i) => {
      if (starts[i]) previous = null;
      if (v === null) return;
      if (previous !== null) {
        const d = v - previous;
        steps++;
        if (d === 1) ones++;
        if (d >= 0) up += d;
        else if (v >= previous * RESET_SHARE) down -= d;
      }
      previous = v;
    });
    // 1, 2, 3, ... is a row number, not a meter.
    if (steps === 0 || up === 0 || ones >= steps * 0.95) continue;
    const climb = (up - down) / (up + down);
    if (climb < 0.8) {
      if (climb >= 0.5) noisy.push({ col, values });
      continue;
    }
    col.counter = true;
    const perSecond = elapsedSeconds > 0 ? (up - down) / elapsedSeconds : 0;
    if (/(hour|jam|runtime|uptime|engine_?time)/i.test(col.name) && perSecond > 0.05 && perSecond <= 1.02) col.clock = "seconds";
    counters.push({ col, values });
  }

  findRelations(evidence, counters.slice(0, MAX_COUNTERS), noisy.slice(0, MAX_COUNTERS), columns, rows, starts);
  calibrateDistance(evidence, counters, rows, starts);
  return { evidence, ordered };
}

/** "volume1" and "volume1_l", or "distance" and "totaldistance"; not "volume1" and "volume10". */
function sameSubject(a: string, b: string): boolean {
  const [short, long] = [a.toLowerCase(), b.toLowerCase()].sort((x, y) => x.length - y.length);
  const at = long.indexOf(short);
  return at >= 0 && !(/\d$/.test(short) && /^\d/.test(long.slice(at + short.length)));
}

function findRelations(
  evidence: Evidence,
  counters: Series[],
  noisy: Series[],
  columns: ColumnEvidence[],
  rows: Row[],
  starts: boolean[]
) {
  const range = (c: ColumnEvidence) => c.max! - c.min!;
  const repeats = new Set<string>();
  const hasUnit = (name: string) => /_(l|liter|litre|kwh|km|m3)$/i.test(name);

  // The same meter in two units: b = k * a + offset on every row. The names must agree too:
  // any two meters that climb steadily are proportional to each other.
  for (let i = 0; i < counters.length; i++) {
    for (let j = i + 1; j < counters.length; j++) {
      const [a, b] = [counters[i], counters[j]];
      if (repeats.has(a.col.name) || repeats.has(b.col.name) || !sameSubject(a.col.name, b.col.name)) continue;
      const k = range(b.col) / range(a.col);
      const same = a.values.every((v, r) => {
        const w = b.values[r];
        return v === null || w === null || Math.abs(b.col.min! + k * (v - a.col.min!) - w) <= range(b.col) * 1e-4;
      });
      if (!same) continue;
      const [keep, drop] = hasUnit(b.col.name) && !hasUnit(a.col.name) ? [b, a] : [a, b];
      repeats.add(drop.col.name);
      evidence.relations.push({ kind: "repeat", column: drop.col.name, of: keep.col.name });
    }
  }

  // Net use: supply meter minus return meter. The smallest of the three is the result.
  const pool = counters.filter((c) => !repeats.has(c.col.name) && !c.col.clock).sort((a, b) => range(a.col) - range(b.col));
  const results = new Set<string>();
  for (const a of [...pool, ...noisy]) {
    for (const b of pool) {
      for (const c of pool) {
        if (a === b || a === c || b === c || results.has(a.col.name)) continue;
        if (range(a.col) > range(b.col) || range(a.col) > range(c.col)) continue;
        if (results.has(b.col.name) || results.has(c.col.name)) continue;
        const holds = a.values.every((v, r) => {
          const [x, y] = [b.values[r], c.values[r]];
          return v === null || x === null || y === null || Math.abs(x - y - v) <= range(a.col) * 1e-4;
        });
        if (!holds) continue;
        results.add(a.col.name);
        a.col.counter = true;
        evidence.relations.push({ kind: "difference", column: a.col.name, minus: [b.col.name, c.col.name] });
      }
    }
  }

  // A column that already holds the change of a counter per row.
  for (const col of columns) {
    if (col.kind !== "number" || col.counter || col.clock || col.min! < 0 || col.distinct < 10) continue;
    for (const c of counters) {
      if (repeats.has(c.col.name) || c.col.clock || !sameSubject(col.name, c.col.name)) continue;
      const pairs: [number, number][] = [];
      let sumX = 0;
      let sumD = 0;
      for (let i = 1; i < rows.length; i++) {
        const [x, now, before] = [toNumber(rows[i][col.name]), c.values[i], c.values[i - 1]];
        if (starts[i] || x === null || now === null || before === null) continue;
        const d = Math.abs(now - before);
        pairs.push([x, d]);
        sumX += x;
        sumD += d;
      }
      if (sumX === 0 || sumD === 0) continue;
      const k = sumX / sumD;
      if (pairs.reduce((s, [x, d]) => s + Math.abs(x - k * d), 0) > sumX * 0.05) continue;
      repeats.add(col.name);
      evidence.relations.push({ kind: "repeat", column: col.name, of: c.col.name });
      break;
    }
  }
}

/** The GPS track tells whether a distance counter runs in metres or kilometres. */
function calibrateDistance(
  evidence: Evidence,
  counters: Series[],
  rows: Row[],
  starts: boolean[]
) {
  const { latColumn, lngColumn } = evidence;
  if (!latColumn || !lngColumn) return;
  for (const { col, values } of counters.filter((c) => DISTANCE_NAME_RE.test(c.col.name))) {
    let metres = 0;
    let counted = 0;
    for (let i = 1; i < rows.length; i++) {
      const [now, before] = [values[i], values[i - 1]];
      const point = [rows[i - 1][latColumn], rows[i - 1][lngColumn], rows[i][latColumn], rows[i][lngColumn]].map(toNumber);
      if (starts[i] || now === null || before === null || point.some((p) => p === null)) continue;
      metres += haversineMetres(...(point as [number, number, number, number]));
      counted += Math.abs(now - before);
    }
    if (metres === 0 || counted === 0) continue;
    const ratio = counted / metres;
    if (ratio > 0.8 && ratio < 1.25) evidence.distanceKmFactor[col.name] = 0.001;
    else if (ratio > 0.0008 && ratio < 0.00125) evidence.distanceKmFactor[col.name] = 1;
  }
}
