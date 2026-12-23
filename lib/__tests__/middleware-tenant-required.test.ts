// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy as middleware } from "../../proxy";
import { resetRateLimitStore } from "../rate-limit";
import { signSession, type SessionData } from "../auth";

const base: SessionData = {
  id: 1,
  userId: 1,
  name: "Test",
  email: "test@example.com",
  role: "ANALYST",
};

async function call(path: string, session?: SessionData, method = "GET") {
  const headers: Record<string, string> = {};
  if (session) headers.authorization = `Bearer ${await signSession(session)}`;
  return middleware(new NextRequest(`http://localhost${path}`, { method, headers }));
}

describe("middleware: tenant-less sessions are rejected (fail closed)", () => {
  beforeEach(() => resetRateLimitStore());
  it.each([
    "/api/lakehouse/tables",
    "/api/tanya-data",
    "/api/copilot/chat",
    "/api/pipelines",
    "/api/sources",
    "/api/dashboards",
  ])("returns 403 TENANT_REQUIRED for %s", async (path) => {
    const res = await call(path, base);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("TENANT_REQUIRED");
  });

  it("rejects tenant-less ADMIN too", async () => {
    const res = await call("/api/users", { ...base, role: "ADMIN" });
    expect(res.status).toBe(403);
  });

  it("allows sessions that have a tenant", async () => {
    const res = await call("/api/lakehouse/tables", { ...base, tenantId: 7 });
    expect(res.status).toBe(200);
  });

  it("still returns 401 (not 403) when unauthenticated", async () => {
    const res = await call("/api/lakehouse/tables");
    expect(res.status).toBe(401);
  });

  it("keeps public routes reachable without a tenant", async () => {
    const res = await call("/api/health");
    expect(res.status).toBe(200);
    const sessionRes = await call("/api/auth/session", base);
    expect(sessionRes.status).toBe(200);
  });
});
