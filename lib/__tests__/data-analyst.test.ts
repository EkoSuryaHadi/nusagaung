// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  lakehouseTable: { findFirst: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  dataLineage: { findMany: vi.fn(), upsert: vi.fn() },
  $queryRawUnsafe: vi.fn(),
  $executeRawUnsafe: vi.fn(),
  $transaction: vi.fn(),
}));
const getSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db, default: db }));
vi.mock("@/lib/auth", () => ({ getSession }));

import { POST } from "@/app/api/lakehouse/analyze/route";
import { loadAnalysis } from "@/lib/data-analyst/agent";
import { applyAiAnswer } from "@/lib/data-analyst/ai";
import { buildAnalystDashboard } from "@/lib/data-analyst/dashboard";
import { gatherEvidence } from "@/lib/data-analyst/evidence";
import { buildPlan, metricsByImportance, needsPreparedTable, readableLabel } from "@/lib/data-analyst/plan";
import { describeResults, prepareRows, toDeltas } from "@/lib/data-analyst/prepare";
import { splitCleanAndDirtyRows } from "@/lib/silver-promoter";

const START = Date.UTC(2025, 1, 11);
const SCHEMA = [
  { name: "dt", type: "timestamp without time zone" },
  { name: "lat", type: "double precision" },
  { name: "lng", type: "double precision" },
  { name: "course", type: "bigint" },
  { name: "enginerpm1", type: "bigint" },
  { name: "battery_voltage", type: "bigint" },
  { name: "supply", type: "bigint" },
  { name: "supply_l", type: "double precision" },
  { name: "return_l", type: "double precision" },
  { name: "fuelused1_l", type: "double precision" },
  { name: "totaldistance", type: "double precision" },
  { name: "enginehours", type: "bigint" },
  { name: "firmwaremajor", type: "bigint" },
  { name: "payload", type: "text" },
];

/** A vessel tracker: 10-minute readings, running totals, millivolts, metres and seconds. */
function telemetry(count = 300) {
  return Array.from({ length: count }, (_, i) => {
    const supply = 1000 + i * 2 + (i % 3) * 0.5;
    const returned = 500 + i * 1.5 + (i % 2) * 0.25;
    return {
      dt: new Date(START + i * 600_000),
      lat: -3.4 + i * 0.001,
      lng: 122.2,
      course: (i * 37) % 360,
      enginerpm1: 600 + (i % 50) * 5,
      battery_voltage: 8070 + (i % 20),
      supply: supply * 64,
      supply_l: supply,
      return_l: returned,
      fuelused1_l: supply - returned,
      totaldistance: 16_000_000 + i * 111.19,
      enginehours: 12_000_000 + i * 600,
      firmwaremajor: 5,
      payload: null,
    } as Record<string, unknown>;
  });
}

const analyse = (rows = telemetry(), schema = SCHEMA, name = "Fuel Consumption") => {
  const { evidence, ordered } = gatherEvidence(schema, rows);
  const plan = buildPlan(evidence, name);
  return { evidence, ordered, plan, column: (source: string) => plan.columns.find((c) => c.source === source)! };
};

describe("cleaning readings in another unit", () => {
  it("keeps rows whose battery voltage is in millivolt", () => {
    const split = splitCleanAndDirtyRows(SCHEMA, telemetry());
    expect(split.quarantinedRows).toHaveLength(0);
  });

  it("does not empty a table when a rule expects another unit, but still removes single bad readings", () => {
    const schema = [{ name: "device_id", type: "text" }, { name: "ts", type: "timestamp" }, { name: "suhu", type: "double precision" }];
    const rows = (suhu: (i: number) => number) =>
      Array.from({ length: 40 }, (_, i) => ({ device_id: "A", ts: new Date(START + i * 60_000), suhu: suhu(i) }));
    expect(splitCleanAndDirtyRows(schema, rows((i) => 300 + i)).quarantinedRows).toHaveLength(0);
    expect(splitCleanAndDirtyRows(schema, rows((i) => (i === 7 ? 999 : 25))).reasonCounts).toMatchObject({ "OUT_OF_RANGE:suhu": 1 });
  });
});

describe("understanding the columns", () => {
  it("finds net use, repeated meters, and the real units", () => {
    const { evidence, column } = analyse();
    expect(evidence.relations).toContainEqual({ kind: "difference", column: "fuelused1_l", minus: ["supply_l", "return_l"] });
    expect(evidence.relations).toContainEqual({ kind: "repeat", column: "supply", of: "supply_l" });
    expect(column("totaldistance")).toMatchObject({ transform: "delta", unit: "km", scale: 0.001 });
    expect(column("enginehours")).toMatchObject({ transform: "delta", unit: "jam", scale: 1 / 3600 });
    expect(column("battery_voltage")).toMatchObject({ unit: "V", scale: 0.001, aggregation: "AVG" });
  });

  it("leaves out empty and constant columns and never charts a direction", () => {
    const { column } = analyse();
    expect(column("payload").skip).toBe("empty");
    expect(column("firmwaremajor").skip).toBe("constant");
    expect(column("course").role).toBe("context");
  });

  it("puts net fuel use first and its input meters last", () => {
    const ranked = metricsByImportance(analyse().plan).map((c) => c.source);
    expect(ranked[0]).toBe("fuelused1_l");
    expect(ranked.slice(-2).sort()).toEqual(["return_l", "supply_l"]);
  });

  it("does not take a row number for a meter", () => {
    const rows = telemetry(60).map((r, i) => ({ ...r, urutan: i + 1 }));
    const { evidence } = analyse(rows, [...SCHEMA, { name: "urutan", type: "bigint" }]);
    expect(evidence.columns.find((c) => c.name === "urutan")?.counter).toBeUndefined();
  });

  it("leaves business tables as they are", () => {
    const schema = [
      { name: "Tanggal", type: "timestamp" },
      { name: "Customer", type: "text" },
      { name: "Harga", type: "double precision" },
    ];
    const rows = Array.from({ length: 50 }, (_, i) => ({ Tanggal: new Date(START + i * 86_400_000), Customer: `C${i % 5}`, Harga: 1000 + i * 10 }));
    expect(needsPreparedTable(analyse(rows, schema, "Penjualan").plan)).toBe(false);
  });

  it("writes device names readably", () => {
    expect(readableLabel("flowmeterfuelused1_l")).toBe("BBM terpakai 1");
    expect(readableLabel("engine_temp")).toBe("Suhu");
    expect(readableLabel("beban_poros")).toBe("Beban poros");
  });
});

describe("meter readings to use per reading", () => {
  const one = (n: number) => Array.from({ length: n }, (_, i) => i === 0);
  const sum = (v: (number | null)[]) => v.reduce<number>((s, x) => s + (x ?? 0), 0);

  it("adds up to last minus first, also when a late packet dips and recovers", () => {
    expect(sum(toDeltas([100, 110, 105, 130], one(4)))).toBe(30);
  });

  it("skips one stray zero but counts on after a real restart", () => {
    expect(sum(toDeltas([1000, 1010, 0, 1020], one(4)))).toBe(20);
    expect(sum(toDeltas([1000, 1010, 5, 15], one(4)))).toBe(25);
  });

  it("never subtracts one device from another, and leaves gaps empty", () => {
    expect(toDeltas([10, 20, 500, null, 530], [true, false, true, false, false])).toEqual([null, 10, null, null, 30]);
  });
});

describe("prepared table and dashboard", () => {
  const rows = telemetry();
  const { plan, ordered, evidence, column } = analyse(rows);
  const prepared = prepareRows(plan, ordered, evidence);
  const total = (source: string) => prepared.rows.reduce((s, r) => s + (Number(r[column(source).name]) || 0), 0);

  it("keeps the totals of the original meters", () => {
    const last = rows[rows.length - 1];
    expect(total("fuelused1_l")).toBeCloseTo(Number(last.fuelused1_l) - Number(rows[0].fuelused1_l), 3);
    expect(total("totaldistance")).toBeCloseTo((299 * 111.19) / 1000, 2);
    expect(total("enginehours")).toBeCloseTo((299 * 600) / 3600, 2);
  });

  it("warns when the hour meter runs while the engine stands still", () => {
    const resultsOf = (data: Record<string, unknown>[]) => {
      const a = analyse(data);
      return describeResults(a.plan, a.evidence, prepareRows(a.plan, a.ordered, a.evidence).rows).join();
    };
    expect(resultsOf(rows)).not.toContain("Periksa");
    expect(resultsOf(rows.map((r, i) => (i % 2 ? { ...r, enginerpm1: 0 } : r)))).toContain("Periksa Jam mesin");
  });

  it("charts only columns that exist, with a summary for the reader", () => {
    const widgets = buildAnalystDashboard("gold/viz_x", plan, describeResults(plan, evidence, prepared.rows));
    const names = new Set(prepared.columns.map((c) => c.name));
    for (const { config } of widgets) {
      for (const f of [config.xField, config.kpiField, ...((config.yFields as string[]) ?? [])]) {
        if (f) expect(names.has(f as string)).toBe(true);
      }
    }
    expect(widgets[0]).toMatchObject({ type: "KPI", title: "Total BBM terpakai 1" });
    expect(widgets.find((w) => w.type === "TEXT")?.config.content).toContain("BBM terpakai 1");
  });
});

describe("AI help", () => {
  it("may rename and rank, but not touch units or calculations", () => {
    const { plan, column } = analyse();
    const refined = applyAiAnswer(plan, {
      columns: [
        { name: "fuelused1_l", label: "Solar mesin utama", importance: 500, unit: "galon", transform: null },
        { name: "enginerpm1", label: "<script>alert(1)</script>", importance: "x" },
        { name: "tidak_ada", label: "Karangan", importance: 99 },
      ],
    })!;
    const find = (s: string) => refined.columns.find((c) => c.source === s)!;
    expect(find("fuelused1_l")).toEqual({ ...column("fuelused1_l"), label: "Solar mesin utama", importance: 100 });
    expect(find("enginerpm1")).toEqual(column("enginerpm1"));
    const pushed = applyAiAnswer(plan, { columns: [{ name: "supply_l", label: "Total Pasokan total", importance: 100 }] })!;
    expect(metricsByImportance(pushed)[0].source).toBe("fuelused1_l");
    const supply = pushed.columns.find((c) => c.source === "supply_l")!;
    expect(supply.label).toBe("Pasokan");
    expect(supply.importance).toBeLessThan(20);
    expect(refined.columns).toHaveLength(plan.columns.length);
    expect(applyAiAnswer(plan, { columns: [] })).toBeNull();
    expect(applyAiAnswer(plan, "halo")).toBeNull();
  });
});

describe("POST /api/lakehouse/analyze", () => {
  const call = (body: unknown) =>
    POST(new Request("http://localhost/api/lakehouse/analyze", { method: "POST", body: JSON.stringify(body) }) as never);
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("REDIS_URL", "");
    getSession.mockResolvedValue({ userId: 1, tenantId: 7 });
    db.lakehouseTable.findFirst.mockResolvedValue({ displayName: "x", qualityScore: 98 });
    db.lakehouseTable.findUnique.mockResolvedValue(null);
    db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
    db.$queryRawUnsafe.mockImplementation(async (sql: string) => (/information_schema/.test(sql) ? SCHEMA : telemetry()));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("requires a login and a table of the caller's own tenant", async () => {
    getSession.mockResolvedValueOnce(null);
    expect((await call({ table: "silver_x" })).status).toBe(401);
    db.lakehouseTable.findFirst.mockResolvedValue(null);
    expect((await call({ table: "silver_x" })).status).toBe(404);
    expect(db.lakehouseTable.findFirst.mock.calls[0][0].where.OR).toEqual([{ tenantId: 7 }, { tenantId: null }]);
    expect((await call({ table: 'x"; DROP TABLE y' })).status).toBe(400);
    expect(db.$executeRawUnsafe).not.toHaveBeenCalled();
  });

  it("stores the prepared table and its plan for the dashboard", async () => {
    const body = await (await call({ table: "silver_kapal", name: "Fuel" })).json();
    expect(body).toMatchObject({ dataSource: "gold/viz_kapal", prepared: true, usedAi: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.lakehouseTable.upsert.mock.calls[0][0].create).toMatchObject({ layer: "GOLD", tenantId: 7, rowsCount: 300 });
    const { transform } = db.dataLineage.upsert.mock.calls[0][0].create;
    db.dataLineage.findMany.mockResolvedValue([{ transform: "bukan json" }, { transform }]);
    expect((await loadAnalysis("gold", "viz_kapal"))?.plan.measurable).toBe(true);
    expect(await loadAnalysis("silver", "viz_kapal")).toBeNull();
  });

  it("does not overwrite a table of another tenant", async () => {
    db.lakehouseTable.findUnique.mockResolvedValue({ tenantId: 99 });
    expect((await (await call({ table: "silver_kapal" })).json()).dataSource).toBe("gold/viz_kapal_t7");
  });

  it("sends the AI column names and numbers, never cell text, and works on when it fails", async () => {
    vi.stubEnv("AI_API_KEY", "test-key");
    fetchMock.mockResolvedValue({ ok: false, status: 429 });
    db.$queryRawUnsafe.mockImplementation(async (sql: string) =>
      /information_schema/.test(sql)
        ? [...SCHEMA, { name: "operator", type: "text" }]
        : telemetry().map((r, i) => ({ ...r, operator: i % 2 ? "Budi Rahasia" : "Siti Rahasia" }))
    );
    const body = await (await call({ table: "silver_kapal" })).json();
    expect(body).toMatchObject({ prepared: true, usedAi: false });
    expect(body.aiNotice).toContain("429");
    const sent = JSON.parse(JSON.parse(fetchMock.mock.calls[0][1].body).messages[1].content);
    const names = sent.columns.map((c: { name: string }) => c.name);
    expect(names).toContain("fuelused1_l");
    expect(names).not.toContain("return_l");
    expect(fetchMock.mock.calls[0][1].body).not.toContain("Rahasia");
  });
});
