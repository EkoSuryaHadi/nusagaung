// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { buildAttention } from "@/lib/attention";
import { axisFractionDigits } from "@/lib/chart-axis";
import { timeAgo } from "@/lib/relative-time";
import { connectedIds } from "@/components/lineage/LineageCanvas";

const { getSession, db } = vi.hoisted(() => {
  const model = () => ({ findMany: vi.fn() });
  return {
    getSession: vi.fn(),
    db: { lakehouseTable: model(), pipeline: model(), dataSource: model(), dashboard: model() },
  };
});
vi.mock("@/lib/auth", () => ({ getSession: () => getSession() }));
vi.mock("@/lib/prisma", () => ({ prisma: db, default: db }));

const run = (status: string, errorMessage: string | null = null) => [{ status, errorMessage }];
const table = (tableName: string, qualityScore: number | null, qualityDetails: string | null = "{}") => ({
  layer: "BRONZE",
  tableName,
  displayName: tableName,
  qualityScore,
  qualityDetails,
});

describe("buildAttention", () => {
  it("hanya memuat pipeline yang eksekusi terakhirnya gagal", () => {
    const items = buildAttention({
      pipelines: [
        { id: 1, name: "A", runs: run("FAILED", "kolom hilang\nstack") },
        { id: 2, name: "B", runs: run("SUCCESS") },
        { id: 3, name: "C", runs: [] },
      ],
      sources: [],
      tables: [],
    });
    expect(items.map((i) => i.id)).toEqual(["pipeline-1"]);
    expect(items[0].detail).toBe("kolom hilang");
  });

  it("mengabaikan tabel yang belum diaudit dan mendahulukan yang mendesak", () => {
    const items = buildAttention({
      pipelines: [],
      sources: [{ id: 9, name: "S" }],
      tables: [table("sedang", 87), table("buruk", 40), table("bersih", 99), table("belum", 50, null)],
    });
    expect(items.map((i) => [i.id, i.severity])).toEqual([
      ["source-9", "danger"],
      ["table-BRONZE-buruk", "danger"],
      ["table-BRONZE-sedang", "warning"],
    ]);
  });
});

describe("axisFractionDigits", () => {
  const label = (v: number, d: number) => v.toLocaleString("id-ID", { notation: "compact", maximumFractionDigits: d });

  it("membuat label sumbu berbeda pada rentang sempit di angka ribuan dan jutaan", () => {
    for (const ticks of [[1100, 1150, 1200, 1250, 1300], [5_000_000, 5_010_000, 5_020_000, 5_030_000]]) {
      const labels = ticks.map((t) => label(t, axisFractionDigits(ticks)));
      expect(new Set(labels).size).toBe(ticks.length);
    }
  });

  it("aman untuk data kosong, tunggal, atau bukan angka", () => {
    expect(axisFractionDigits([])).toBe(1);
    expect(axisFractionDigits([5])).toBe(1);
    expect(axisFractionDigits([NaN, NaN])).toBe(1);
  });
});

describe("timeAgo", () => {
  it("memakai bahasa Indonesia", () => {
    const ago = (min: number) => timeAgo(new Date(Date.now() - min * 60_000));
    expect(ago(0)).toBe("baru saja");
    expect(ago(5)).toBe("5 menit lalu");
    expect(ago(240)).toBe("4 jam lalu");
    expect(timeAgo(null)).toBe("Belum pernah");
  });
});

describe("connectedIds", () => {
  it("menelusuri hulu dan hilir tanpa menyeret cabang saudara atau macet pada siklus", () => {
    const edges = [
      { source: "a", target: "b" },
      { source: "x", target: "y" },
      { source: "a", target: "saudara" },
      { source: "b", target: "c" },
      { source: "c", target: "b" },
    ];
    expect([...connectedIds("b", edges)].sort()).toEqual(["a", "b", "c"]);
  });
});

describe("GET /api/search", () => {
  const search = async (q: string) => {
    const { GET } = await import("@/app/api/search/route");
    return GET(new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ userId: 8, tenantId: 1, role: "VIEWER" });
    Object.values(db).forEach((m) => m.findMany.mockResolvedValue([]));
  });

  it("menolak tanpa sesi", async () => {
    getSession.mockResolvedValue(null);
    expect((await search("produksi")).status).toBe(401);
  });

  it("tidak menyentuh database untuk kata kunci terlalu pendek", async () => {
    expect(await (await search("p")).json()).toEqual({ results: [] });
    expect(db.pipeline.findMany).not.toHaveBeenCalled();
  });

  it("membatasi semua query ke tenant pengguna", async () => {
    db.lakehouseTable.findMany.mockResolvedValue([{ layer: "GOLD", tableName: "agg", displayName: "Agregat" }]);
    const body = await (await search("agg")).json();
    expect(body.results[0]).toMatchObject({ type: "table", href: "/lakehouse/gold/agg" });
    for (const model of Object.values(db)) {
      expect(model.findMany.mock.calls[0][0].where.tenantId).toBe(1);
    }
  });
});
