import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockGetSession = vi.fn();
const mockExecuteRaw = vi.fn();
const mockQueryRaw = vi.fn();
const mockFindManyTables = vi.fn();
const mockFindFirstTable = vi.fn();

vi.mock("@/lib/auth", () => ({
  getSession: () => mockGetSession(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $executeRawUnsafe: (...args: unknown[]) => mockExecuteRaw(...args),
    $queryRawUnsafe: (...args: unknown[]) => mockQueryRaw(...args),
    lakehouseTable: {
      findMany: (...args: unknown[]) => mockFindManyTables(...args),
      findFirst: (...args: unknown[]) => mockFindFirstTable(...args),
    },
  },
}));

import { GET, DELETE } from "@/app/api/lakehouse/quarantine/route";

describe("API /api/lakehouse/quarantine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(0);
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetSession.mockResolvedValue(null);
    expect((await GET(new NextRequest("http://localhost/api/lakehouse/quarantine"))).status).toBe(401);
    expect(
      (
        await DELETE(
          new NextRequest("http://localhost/api/lakehouse/quarantine", { method: "DELETE" })
        )
      ).status
    ).toBe(401);
  });

  it("rejects invalid sourceTable identifier with 400", async () => {
    mockGetSession.mockResolvedValue({ userId: 1, tenantId: 1, role: "ADMIN" });
    const res = await GET(
      new NextRequest("http://localhost/api/lakehouse/quarantine?sourceTable=bad;DROP")
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when non-admin requests quarantine rows for another tenant table", async () => {
    mockGetSession.mockResolvedValue({ userId: 2, tenantId: 10, role: "ANALYST" });
    mockFindManyTables.mockResolvedValue([{ tableName: "bronze_my_iot" }]);

    const res = await GET(
      new NextRequest("http://localhost/api/lakehouse/quarantine?sourceTable=bronze_other_tenant")
    );
    expect(res.status).toBe(404);
  });

  it("forbids non-admin bulk clear without sourceTable or id", async () => {
    mockGetSession.mockResolvedValue({ userId: 2, tenantId: 10, role: "ANALYST" });
    const res = await DELETE(
      new NextRequest("http://localhost/api/lakehouse/quarantine", { method: "DELETE" })
    );
    expect(res.status).toBe(403);
  });
});
