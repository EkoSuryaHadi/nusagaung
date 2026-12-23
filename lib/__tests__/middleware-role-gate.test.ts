// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy as middleware } from "../../proxy";
import { resetRateLimitStore } from "../rate-limit";
import { signSession, type Role, type SessionData } from "../auth";

function session(role: Role | string): SessionData {
  return {
    id: 1,
    userId: 1,
    name: "Test",
    email: "test@example.com",
    role: role as Role,
    tenantId: 7,
  };
}

async function call(path: string, method: string, role: Role | string) {
  const token = await signSession(session(role));
  return middleware(
    new NextRequest(`http://localhost${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
    })
  );
}

const WRITES: Array<[string, string]> = [
  ["POST", "/api/pipelines"],
  ["PUT", "/api/pipelines/1"],
  ["DELETE", "/api/pipelines/1"],
  ["POST", "/api/pipelines/1/run"],
  ["POST", "/api/sources"],
  ["PUT", "/api/sources/1"],
  ["DELETE", "/api/sources/1"],
  ["POST", "/api/dashboards"],
  ["DELETE", "/api/dashboards/1"],
  ["POST", "/api/dashboards/1/share"],
  ["DELETE", "/api/lakehouse/gold/sales"],
  ["PATCH", "/api/reverse-etl/1"],
];

describe("middleware role gate: VIEWER is read-only", () => {
  beforeEach(() => resetRateLimitStore());
  it.each(WRITES)("403 for VIEWER %s %s", async (method, path) => {
    const res = await call(path, method, "VIEWER");
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("FORBIDDEN");
  });

  it("403 for unknown / lowercase-garbage roles (fail closed)", async () => {
    expect((await call("/api/pipelines", "POST", "GUEST")).status).toBe(403);
    expect((await call("/api/pipelines", "POST", "")).status).toBe(403);
  });

  it.each(WRITES)("passes for ANALYST %s %s", async (method, path) => {
    expect((await call(path, method, "ANALYST")).status).toBe(200);
  });

  it.each(WRITES)("passes for ADMIN %s %s", async (method, path) => {
    expect((await call(path, method, "ADMIN")).status).toBe(200);
  });

  it("accepts role case-insensitively for mutations", async () => {
    expect((await call("/api/pipelines", "POST", "analyst")).status).toBe(200);
  });

  it.each([
    "/api/tanya-data",
    "/api/copilot/chat",
    "/api/dashboards/12/data",
    "/api/dashboards/12/drilldown",
  ])("VIEWER may POST read-only query endpoint %s", async (path) => {
    expect((await call(path, "POST", "VIEWER")).status).toBe(200);
  });

  it("VIEWER safe-list does not leak to look-alike paths", async () => {
    expect((await call("/api/dashboards/12/data/extra", "POST", "VIEWER")).status).toBe(403);
    expect((await call("/api/dashboards/12/data", "DELETE", "VIEWER")).status).toBe(403);
    expect((await call("/api/tanya-data", "PUT", "VIEWER")).status).toBe(403);
  });

  it("VIEWER can still read (GET)", async () => {
    expect((await call("/api/pipelines", "GET", "VIEWER")).status).toBe(200);
    expect((await call("/api/lakehouse/tables", "GET", "VIEWER")).status).toBe(200);
  });
});
