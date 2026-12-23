// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { getSession, db } = vi.hoisted(() => ({
  getSession: vi.fn(),
  db: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    lakehouseTable: { findFirst: vi.fn(), findUnique: vi.fn() },
    reverseEtlDestination: { create: vi.fn() },
    $queryRawUnsafe: vi.fn(),
  },
}));
vi.mock("@/lib/auth", () => ({ getSession: () => getSession() }));
vi.mock("@/lib/prisma", () => ({ prisma: db, default: db }));

import { canWriteTable, resolveTableName, findForbiddenTable } from "@/lib/table-access";

const analyst = { userId: 8, tenantId: 1, role: "ANALYST" };
const post = (body: unknown) =>
  new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(body) });
const distinct = (column: string) =>
  [
    new NextRequest(`http://localhost/api/x?column=${encodeURIComponent(column)}`),
    { params: Promise.resolve({ layer: "silver", table: "orders" }) },
  ] as const;

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue(analyst);
});

describe("forgot password", () => {
  it("never returns the reset token or link", async () => {
    db.user.findUnique.mockResolvedValue({ id: 1 });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { POST } = await import("@/app/api/auth/forgot-password/route");

    const body = await (await POST(post({ email: "a@example.test" }))).json();

    expect(body.token).toBeUndefined();
    expect(body.resetUrl).toBeUndefined();
    expect(db.user.update).toHaveBeenCalled();
  });
});

describe("distinct values", () => {
  it("rejects SQL injection through the column name", async () => {
    const { GET } = await import("@/app/api/lakehouse/[layer]/[table]/distinct/route");

    const res = await GET(...distinct('x" FROM public."User" --'));

    expect(res.status).toBe(400);
    expect(db.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  it("hides another tenant's table", async () => {
    db.lakehouseTable.findFirst.mockResolvedValue(null);
    const { GET } = await import("@/app/api/lakehouse/[layer]/[table]/distinct/route");

    const res = await GET(...distinct("city"));

    expect(res.status).toBe(404);
    expect(db.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  it("masks PII values", async () => {
    db.lakehouseTable.findFirst.mockResolvedValue({ id: 1 });
    db.$queryRawUnsafe.mockResolvedValue([{ email: "budi@example.test" }]);
    const { GET } = await import("@/app/api/lakehouse/[layer]/[table]/distinct/route");

    const body = await (await GET(...distinct("email"))).json();

    expect(body.values).toEqual(["b**i@example.test"]);
  });
});

describe("table ownership", () => {
  it("blocks reverse ETL from a table the tenant does not own", async () => {
    db.lakehouseTable.findFirst.mockResolvedValue(null);
    const { POST } = await import("@/app/api/reverse-etl/route");

    const res = await POST(post({ name: "x", sourceTable: "orders", targetUrl: "https://example.test" }));

    expect(res.status).toBe(404);
    expect(db.reverseEtlDestination.create).not.toHaveBeenCalled();
  });

  it("does not let a tenant overwrite another tenant's table", async () => {
    db.lakehouseTable.findUnique.mockResolvedValue({ tenantId: 2 });

    expect(await canWriteTable("bronze", "raw_orders", 1)).toBe(false);
    expect(await resolveTableName("BRONZE", "raw_orders", 1)).toBe("raw_orders_t1");
  });

  it("flags a JOIN on a foreign table", async () => {
    db.lakehouseTable.findFirst.mockResolvedValue(null);

    const found = await findForbiddenTable([{ type: "JOIN", config: { joinSource: "silver.payroll" } }], null, 1);

    expect(found).toBe("silver.payroll");
  });

  it("allows owned source and new output tables", async () => {
    db.lakehouseTable.findFirst.mockResolvedValue({ id: 1 });
    db.lakehouseTable.findUnique.mockResolvedValue(null);

    const found = await findForbiddenTable(
      [{ type: "OUTPUT", config: "{}", outputLayer: "GOLD", outputTable: "summary" }],
      { layer: "SILVER", table: "orders" },
      1
    );

    expect(found).toBeNull();
  });
});
