// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const getSession = vi.fn();
const db = {
  pipeline: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
  pipelineStep: { deleteMany: vi.fn() },
  dataSource: { findFirst: vi.fn(), findMany: vi.fn() },
  reverseEtlDestination: { findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
};
vi.mock("@/lib/auth", () => ({ getSession: () => getSession() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { readScope, redactSource } from "@/lib/read-scope";

const viewer = { userId: 7, tenantId: 1, role: "VIEWER" };
const analyst = { userId: 8, tenantId: 1, role: "ANALYST" };
const params = { params: Promise.resolve({ id: "5" }) };
const req = (method: string, body?: unknown) =>
  new NextRequest("http://localhost/api/x", { method, body: body ? JSON.stringify(body) : undefined });

beforeEach(() => vi.clearAllMocks());

describe("readScope", () => {
  it("scopes by tenant and falls back to own rows without one", () => {
    expect(readScope(viewer)).toEqual({ tenantId: 1 });
    expect(readScope({ userId: 7, tenantId: null })).toEqual({ userId: 7 });
  });
});

describe("redactSource", () => {
  const source = {
    userId: 2,
    config: JSON.stringify({ host: "db.internal", user: "root", encryptedPassword: "x", table: "orders" }),
  };

  it("keeps the config for the owner", () => {
    expect(redactSource(source, 2)).toBe(source);
  });

  it("drops connection details and credentials for others", () => {
    expect(JSON.parse(redactSource(source, 7).config)).toEqual({ table: "orders" });
  });

  it("withholds an unparseable config", () => {
    expect(redactSource({ userId: 2, config: "secret" }, 7).config).toBe("{}");
  });
});

describe("tenant-wide reads", () => {
  it("lets a VIEWER list colleagues' pipelines, marked as not owned", async () => {
    getSession.mockResolvedValue(viewer);
    db.pipeline.findMany.mockResolvedValue([{ id: 5, userId: 2 }]);
    const { GET } = await import("@/app/api/pipelines/route");

    const body = await (await GET()).json();

    expect(db.pipeline.findMany.mock.calls[0][0].where).toEqual({ tenantId: 1 });
    expect(body.pipelines).toEqual([{ id: 5, userId: 2, isOwner: false }]);
  });

  it("does not leak source credentials in the list", async () => {
    getSession.mockResolvedValue(viewer);
    db.dataSource.findMany.mockResolvedValue([{ id: 1, userId: 2, config: '{"encryptedPassword":"x"}' }]);
    const { GET } = await import("@/app/api/sources/route");

    const text = await (await GET()).text();

    expect(text).not.toContain("encryptedPassword");
  });
});

describe("writes stay restricted", () => {
  it("PUT on someone else's pipeline is 404 and deletes no steps", async () => {
    getSession.mockResolvedValue(analyst);
    db.pipeline.findFirst.mockResolvedValue(null);
    const { PUT } = await import("@/app/api/pipelines/[id]/route");

    const res = await PUT(req("PUT", { name: "hijack" }), params);

    expect(res.status).toBe(404);
    expect(db.pipeline.findFirst.mock.calls[0][0].where.userId).toBe(8);
    expect(db.pipelineStep.deleteMany).not.toHaveBeenCalled();
    expect(db.pipeline.update).not.toHaveBeenCalled();
  });

  it("POST cannot attach a source outside the caller's tenant", async () => {
    getSession.mockResolvedValue(analyst);
    db.dataSource.findFirst.mockResolvedValue(null);
    const { POST } = await import("@/app/api/pipelines/route");

    const res = await POST(req("POST", { name: "p", sourceId: 99, steps: [{ order: 0, type: "FILTER", config: {} }] }));

    expect(res.status).toBe(404);
    expect(db.pipeline.create).not.toHaveBeenCalled();
  });

  it("PATCH and DELETE on another tenant's reverse ETL destination are 404", async () => {
    getSession.mockResolvedValue(analyst);
    db.reverseEtlDestination.findFirst.mockResolvedValue(null);
    const { PATCH, DELETE } = await import("@/app/api/reverse-etl/[id]/route");

    expect((await PATCH(req("PATCH", { targetUrl: "https://example.test" }), params)).status).toBe(404);
    expect((await DELETE(req("DELETE"), params)).status).toBe(404);
    expect(db.reverseEtlDestination.update).not.toHaveBeenCalled();
    expect(db.reverseEtlDestination.delete).not.toHaveBeenCalled();
  });
});
