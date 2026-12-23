import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockGetSession = vi.fn();
const mockFindMany = vi.fn();
const mockCreate = vi.fn();
const mockFindUnique = vi.fn();
const mockDelete = vi.fn();

vi.mock("@/lib/auth", () => ({
  getSession: () => mockGetSession(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    dashboardTemplate: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
      create: (...args: unknown[]) => mockCreate(...args),
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      delete: (...args: unknown[]) => mockDelete(...args),
    },
  },
}));

import { GET, POST, DELETE } from "@/app/api/dashboard-templates/route";

describe("API /api/dashboard-templates (tenant isolation & auth)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated GET/POST/DELETE with 401", async () => {
    mockGetSession.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(
      (
        await POST(
          new NextRequest("http://localhost/api/dashboard-templates", {
            method: "POST",
            body: JSON.stringify({ name: "X", widgets: [] }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await DELETE(
          new NextRequest("http://localhost/api/dashboard-templates?id=1", {
            method: "DELETE",
          })
        )
      ).status
    ).toBe(401);
  });

  it("scopes GET query strictly to owner or shared templates inside caller tenant", async () => {
    mockGetSession.mockResolvedValue({ userId: 7, tenantId: 42, role: "ANALYST" });
    mockFindMany.mockResolvedValue([]);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(mockFindMany).toHaveBeenCalledWith({
      where: {
        OR: [{ userId: 7 }, { tenantId: 42, isShared: true }],
      },
      orderBy: { createdAt: "desc" },
    });
  });

  it("strips dataSource and filters when saving a template via POST", async () => {
    mockGetSession.mockResolvedValue({ userId: 7, tenantId: 42, role: "ANALYST" });
    mockCreate.mockImplementation(async ({ data }: any) => ({
      id: 99,
      ...data,
      createdAt: new Date("2026-12-20T00:00:00Z"),
    }));

    const res = await POST(
      new NextRequest("http://localhost/api/dashboard-templates", {
        method: "POST",
        body: JSON.stringify({
          name: "IoT Gudang",
          category: "IOT",
          isShared: true,
          widgets: [
            {
              type: "BAR",
              title: "Suhu per Device",
              gridX: 0,
              gridY: 0,
              gridW: 6,
              gridH: 4,
              config: {
                dataSource: "silver/secret_tenant_table",
                xField: "device_id",
                yField: "temperature",
                globalFilters: [{ field: "device_id", value: "D1", operator: "eq" }],
              },
            },
          ],
        }),
      })
    );

    expect(res.status).toBe(201);
    const createdArg = mockCreate.mock.calls[0][0].data;
    expect(createdArg.tenantId).toBe(42);
    expect(createdArg.spec).not.toContain("secret_tenant_table");
    expect(createdArg.spec).not.toContain("globalFilters");
  });

  it("forbids cross-tenant DELETE and non-owner non-ADMIN DELETE with 403", async () => {
    mockGetSession.mockResolvedValue({ userId: 7, tenantId: 42, role: "ANALYST" });
    mockFindUnique.mockResolvedValue({ id: 5, userId: 8, tenantId: 99 });

    const crossTenant = await DELETE(
      new NextRequest("http://localhost/api/dashboard-templates?id=5", {
        method: "DELETE",
      })
    );
    expect(crossTenant.status).toBe(403);
    expect(mockDelete).not.toHaveBeenCalled();

    mockFindUnique.mockResolvedValue({ id: 6, userId: 8, tenantId: 42 });
    const nonOwner = await DELETE(
      new NextRequest("http://localhost/api/dashboard-templates?id=6", {
        method: "DELETE",
      })
    );
    expect(nonOwner.status).toBe(403);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("allows owner DELETE within same tenant", async () => {
    mockGetSession.mockResolvedValue({ userId: 7, tenantId: 42, role: "ANALYST" });
    mockFindUnique.mockResolvedValue({ id: 6, userId: 7, tenantId: 42 });
    mockDelete.mockResolvedValue({ id: 6 });

    const res = await DELETE(
      new NextRequest("http://localhost/api/dashboard-templates?id=6", {
        method: "DELETE",
      })
    );
    expect(res.status).toBe(200);
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: 6 } });
  });
});
