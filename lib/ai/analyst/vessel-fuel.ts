import type { Evidence, Row } from "./evidence";
import type { AnalysisPlan, ColumnPlan } from "./plan";
import type { PreparedColumn } from "./prepare";

/**
 * Extra step for engines with a supply and a return flowmeter (vessels, gensets): net use per
 * engine alone does not tell how long the engines ran, at what RPM, or on which voyage.
 */

export const RUNNING_RPM = 100;
/** A longer silence is missing data, not running time. */
const MAX_GAP_HOURS = 1;
const VOYAGE_STOP_HOURS = 0.5;
const VOYAGE_MIN_KM = 20;
/** Under this speed, GPS distance is mostly drift. */
const UNDERWAY_SPEED = 1;
/** An RPM band needs this many running hours before its fuel rate means something. */
const MIN_BAND_HOURS = 1;
const RPM_BANDS = [500, 600, 700, 800, 900];

export const VESSEL = {
  total: "vessel:total",
  hours: "vessel:hours",
  band: "vessel:rpm-band",
  voyage: "vessel:voyage",
} as const;

export const NO_VOYAGE = "Di luar pelayaran";

interface Engine {
  number: string;
  fuel: ColumnPlan;
  rpm: ColumnPlan;
}

const engineNumber = (source: string) => /(\d+)(?:_[a-z]+)?$/i.exec(source)?.[1];

function findEngines(plan: AnalysisPlan, evidence: Evidence): Engine[] {
  const netUse = new Set(evidence.relations.flatMap((r) => (r.kind === "difference" ? [r.column] : [])));
  const metrics = plan.columns.filter((c) => c.role === "metric");
  return metrics
    .filter((c) => c.unit === "L" && netUse.has(c.source))
    .flatMap((fuel) => {
      const number = engineNumber(fuel.source);
      const rpm = metrics.find((c) => c.unit === "rpm" && engineNumber(c.source) === number);
      return number && rpm ? [{ number, fuel, rpm }] : [];
    })
    .sort((a, b) => Number(a.number) - Number(b.number));
}

const bandLabel = (rpm: number) => {
  if (rpm <= RUNNING_RPM) return "Mati";
  const i = RPM_BANDS.findIndex((top) => rpm <= top);
  if (i < 0) return `${RPM_BANDS[RPM_BANDS.length - 1]}+`;
  return `${i === 0 ? RUNNING_RPM : RPM_BANDS[i - 1]}–${RPM_BANDS[i]}`;
};

const value = (row: Row, column?: ColumnPlan) => {
  const v = column ? row[column.name] : null;
  return typeof v === "number" ? v : null;
};
const fmt = (n: number, digits = n >= 100 ? 0 : 1) => n.toLocaleString("id-ID", { maximumFractionDigits: digits });

interface Voyage {
  rows: number[];
  start: number;
  end: number;
  litres: number;
  km: number;
}

export interface VesselFuel {
  plan: AnalysisPlan;
  columns: PreparedColumn[];
  rows: Row[];
  results: string[];
}

/** Null when the table has no engine with both net fuel use and RPM. */
export function enrichVesselFuel(plan: AnalysisPlan, evidence: Evidence, columns: PreparedColumn[], input: Row[]): VesselFuel | null {
  const engines = findEngines(plan, evidence);
  const time = plan.columns.find((c) => c.role === "time")?.name;
  if (engines.length === 0 || !time) return null;

  const device = plan.columns.find((c) => c.role === "device")?.name;
  const metric = (test: (c: ColumnPlan) => boolean) => plan.columns.find((c) => c.role === "metric" && test(c));
  const distance = metric((c) => c.unit === "km" && c.transform === "delta");
  const speed = plan.columns.find((c) => /^(speed|kecepatan)$/i.test(c.source));
  const level = metric((c) => /fuel_?level|level_?bbm/i.test(c.source));
  const hourMeter = metric((c) => c.unit === "jam" && c.transform === "delta");

  const taken = new Set(columns.map((c) => c.name.toLowerCase()));
  const unique = (base: string) => {
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
    taken.add(name);
    return name;
  };
  const names = {
    total: unique("bbm_total_l"),
    hours: unique("jam_mesin_jalan"),
    band: unique("rentang_rpm"),
    voyage: unique("pelayaran"),
  };

  const rows = input.map((r) => ({ ...r }));
  const last = new Map<string, { row: Row; ms: number; running: boolean }>();
  const open = new Map<string, Voyage>();
  const voyages: Voyage[] = [];
  const bands = new Map<string, Map<string, { litres: number; hours: number }>>();
  let runningHours = 0;
  let totalLitres = 0;
  let levelDrop = 0;
  let levelDropOff = 0;
  let meterHours = 0;
  let meterIdleHours = 0;

  rows.forEach((row, index) => {
    const id = device ? String(row[device] ?? "") : "";
    const ms = Date.parse(`${String(row[time] ?? "")}Z`);
    const before = last.get(id);
    const rpm = Math.max(0, ...engines.map((e) => value(row, e.rpm) ?? 0));
    const running = rpm > RUNNING_RPM;
    const gap = before ? (ms - before.ms) / 3_600_000 : 0;
    const hours = running && gap > 0 && gap <= MAX_GAP_HOURS ? gap : 0;

    const used = engines.map((e) => value(row, e.fuel)).filter((v): v is number => v !== null);
    const litres = used.length ? used.reduce((s, v) => s + v, 0) : null;
    row[names.total] = litres;
    row[names.hours] = hours;
    row[names.band] = bandLabel(rpm);
    row[names.voyage] = NO_VOYAGE;
    totalLitres += litres ?? 0;
    runningHours += hours;

    const metered = value(row, hourMeter);
    if (metered !== null) {
      meterHours += metered;
      if (!running) meterIdleHours += metered;
    }

    if (before) {
      const [now, then] = [value(row, level), value(before.row, level)];
      if (now !== null && then !== null) {
        levelDrop += then - now;
        if (!running && !before.running) levelDropOff += then - now;
      }
      // Rates use only readings with the engine running at both ends.
      if (hours > 0) {
        for (const e of engines) {
          const [a, b, l] = [value(before.row, e.rpm), value(row, e.rpm), value(row, e.fuel)];
          if (a === null || b === null || l === null || a <= RUNNING_RPM || b <= RUNNING_RPM) continue;
          const key = bandLabel((a + b) / 2);
          const perEngine = bands.get(key) ?? new Map();
          const sum = perEngine.get(e.number) ?? { litres: 0, hours: 0 };
          perEngine.set(e.number, { litres: sum.litres + l, hours: sum.hours + hours });
          bands.set(key, perEngine);
        }
      }
    }

    if (running) {
      let voyage = open.get(id);
      if (!voyage || (ms - voyage.end) / 3_600_000 > VOYAGE_STOP_HOURS) {
        voyage = { rows: [], start: ms, end: ms, litres: 0, km: 0 };
        voyages.push(voyage);
        open.set(id, voyage);
      }
      voyage.rows.push(index);
      voyage.end = ms;
      voyage.litres += litres ?? 0;
      const moved = value(row, distance);
      const pace = speed ? Number(row[speed.name]) : Infinity;
      if (moved !== null && pace > UNDERWAY_SPEED) voyage.km += moved;
    }
    last.set(id, { row, ms, running });
  });

  const results: string[] = [];
  if (runningHours > 0) {
    results.push(`**Total BBM: ${fmt(totalLitres)} L** dalam ${fmt(runningHours)} jam mesin jalan (${fmt(totalLitres / runningHours)} L/jam)`);
  }

  // One engine burning nothing where its twin burns fuel points at the meter, not the engine.
  const suspects = new Map<string, string>();
  for (const [band, perEngine] of bands) {
    const rates = [...perEngine]
      .filter(([, s]) => s.hours >= MIN_BAND_HOURS)
      .map(([number, s]) => [number, s.litres / s.hours] as const);
    const highest = Math.max(0, ...rates.map(([, rate]) => rate));
    for (const [number, rate] of rates) {
      if (rate <= 0.5 && highest > 2 && !suspects.has(number)) {
        suspects.set(number, `**Periksa flowmeter mesin ${number}:** pada RPM ${band} tercatat ${fmt(rate)} L/jam, sedangkan mesin lain ${fmt(highest)} L/jam`);
      }
    }
  }
  results.push(...suspects.values());

  if (level && levelDrop > 0 && levelDropOff > levelDrop * 0.1) {
    results.push(`**Level tangki turun saat mesin mati:** ${fmt(levelDropOff)} dari ${fmt(levelDrop)} ${level.unit ?? "satuan"}. Cek genset tanpa flowmeter, sensor, atau kehilangan BBM`);
  }

  if (distance) {
    const long = voyages.filter((v) => v.km > VOYAGE_MIN_KM);
    long.forEach((v, i) => {
      const day = new Date(v.start).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
      const label = `${String(i + 1).padStart(2, "0")}. ${day}`;
      for (const r of v.rows) rows[r][names.voyage] = label;
      if (i < 5) results.push(`Pelayaran ${label}: ${fmt(v.km)} km, ${fmt(v.litres)} L (${fmt(v.litres / v.km)} L/km)`);
    });
    if (long.length > 5) results.push(`Dan ${long.length - 5} pelayaran lain`);
  }

  // An hour meter that also counts standstill must not headline the dashboard.
  const uptimeOnly = meterIdleHours > meterHours * 0.2;
  const added = (source: string, name: string, label: string, extra: Partial<ColumnPlan>): ColumnPlan => ({
    source,
    name,
    label,
    role: "context",
    importance: 0,
    ...extra,
  });
  return {
    plan: {
      ...plan,
      columns: [
        ...plan.columns.map((c) => (uptimeOnly && c === hourMeter ? { ...c, importance: 10 } : c)),
        added(VESSEL.total, names.total, "BBM semua mesin", { role: "metric", unit: "L", aggregation: "SUM", importance: 99 }),
        added(VESSEL.hours, names.hours, "Jam mesin jalan", { role: "metric", unit: "jam", aggregation: "SUM", importance: 95 }),
        added(VESSEL.band, names.band, "Rentang RPM", {}),
        added(VESSEL.voyage, names.voyage, "Pelayaran", {}),
      ],
    },
    columns: [
      ...columns,
      { name: names.total, type: "DOUBLE PRECISION" },
      { name: names.hours, type: "DOUBLE PRECISION" },
      { name: names.band, type: "TEXT" },
      { name: names.voyage, type: "TEXT" },
    ],
    rows,
    results,
  };
}
