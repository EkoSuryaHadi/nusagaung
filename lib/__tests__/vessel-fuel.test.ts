// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {}, default: {} }));
import { buildAnalystDashboard } from "@/lib/data-analyst/dashboard";
import { gatherEvidence } from "@/lib/data-analyst/evidence";
import { buildPlan } from "@/lib/data-analyst/plan";
import { prepareRows } from "@/lib/data-analyst/prepare";
import { enrichVesselFuel, NO_VOYAGE } from "@/lib/data-analyst/vessel-fuel";

const START = Date.UTC(2025, 1, 12);
const NAMES = ["supply1_l", "return1_l", "fuelused1_l", "supply2_l", "return2_l", "fuelused2_l", "totaldistance", "fuellevelmm"];
const SCHEMA = [
  { name: "dt", type: "timestamp without time zone" },
  { name: "enginerpm1", type: "bigint" },
  { name: "enginerpm2", type: "bigint" },
  { name: "speed", type: "double precision" },
  { name: "lat", type: "double precision" },
  { name: "lng", type: "double precision" },
  ...NAMES.map((name) => ({ name, type: "double precision" })),
];

/**
 * 10-minute readings: 2 h moored, 6 h underway, 4 h moored. Engine 1 burns 5 L per reading,
 * engine 2 burns `second`; the tank also drops while moored.
 */
function voyage(second = 3) {
  const m = { supply1_l: 1000, return1_l: 500, supply2_l: 2000, return2_l: 900, totaldistance: 1_000_000, fuellevelmm: 12_000 };
  let lat = -3.4;
  return Array.from({ length: 73 }, (_, i) => {
    const on = i > 12 && i <= 48;
    m.supply1_l += on ? 20 : 0;
    m.return1_l += on ? 15 : 0;
    m.supply2_l += on ? 12 : 0;
    m.return2_l += on ? 12 - second : 0;
    m.totaldistance += on ? 1500 : 0;
    // The GPS track lets the analyst see that the distance counter runs in metres.
    lat += on ? 1500 / 111_195 : 0;
    m.fuellevelmm -= on ? 20 : 5;
    return {
      dt: new Date(START + i * 600_000),
      // Small differences keep the columns from being constant.
      enginerpm1: on ? 810 + (i % 17) * 3 : 0,
      enginerpm2: on ? 815 + (i % 13) * 3 : 0,
      speed: on ? 4 + (i % 3) / 10 : 0.1,
      lat,
      lng: 122.2,
      ...m,
      fuelused1_l: m.supply1_l - m.return1_l,
      fuelused2_l: m.supply2_l - m.return2_l,
    } as Record<string, unknown>;
  });
}

function run(rows = voyage(), schema = SCHEMA) {
  const { evidence, ordered } = gatherEvidence(schema, rows);
  const plan = buildPlan(evidence, "Fuel Consumption");
  const prepared = prepareRows(plan, ordered, evidence);
  return enrichVesselFuel(plan, evidence, prepared.columns, prepared.rows);
}

describe("engines with supply and return flowmeters", () => {
  it("adds total fuel, running hours, RPM band and voyage to every reading", () => {
    const vessel = run()!;
    const sum = (name: string) => vessel.rows.reduce((s, r) => s + ((r[name] as number) ?? 0), 0);
    expect(sum("bbm_total_l")).toBeCloseTo(36 * 8);
    expect(sum("jam_mesin_jalan")).toBeCloseTo(6);
    expect(new Set(vessel.rows.map((r) => r.rentang_rpm))).toEqual(new Set(["Mati", "800–900"]));
    expect(vessel.rows.filter((r) => r.pelayaran !== NO_VOYAGE)).toHaveLength(36);
  });

  it("reports the rate, the voyage and fuel missing from the tank while moored", () => {
    const text = run()!.results.join("\n");
    expect(text).toContain("48 L/jam");
    expect(text).toContain("54 km");
    expect(text).toContain("tangki turun saat mesin mati");
    expect(text).not.toContain("Periksa flowmeter");
  });

  it("points at a flowmeter that reads nothing while the other engine burns fuel", () => {
    expect(run(voyage(0.0001))!.results.join("\n")).toContain("Periksa flowmeter mesin 2");
  });

  it("charts fuel per RPM band and per voyage", () => {
    const titles = buildAnalystDashboard("gold/x", run()!.plan, []).map((w) => w.title);
    expect(titles).toContain("BBM per rentang RPM");
    expect(titles).toContain("BBM per pelayaran");
  });

  it("stays out of tables without engine RPM", () => {
    const schema = SCHEMA.filter((c) => !c.name.startsWith("enginerpm"));
    expect(run(voyage(), schema)).toBeNull();
  });
});
