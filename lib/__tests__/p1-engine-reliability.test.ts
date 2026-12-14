import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { jobQueue } from "../queue";

describe("P1: Engine Reliability & Multi-Tenant Guards", () => {
  it("exposes JobQueue concurrency statistics with controlled maxConcurrency", () => {
    const stats = jobQueue.getQueueStats();
    expect(stats.maxConcurrency).toBeGreaterThanOrEqual(1);
    expect(stats.active).toBeGreaterThanOrEqual(0);
    expect(stats.queued).toBeGreaterThanOrEqual(0);
  });

  it("rejects unauthenticated GET /api/lakehouse/[layer]/[table]/export with 401", async () => {
    const { GET } = await import("@/app/api/lakehouse/[layer]/[table]/export/route");
    const req = new NextRequest("http://localhost:3000/api/lakehouse/gold/sales/export?format=csv");
    const res = await GET(req, {
      params: Promise.resolve({ layer: "gold", table: "sales" }),
    });
    expect(res.status).toBe(401);
  });
});
