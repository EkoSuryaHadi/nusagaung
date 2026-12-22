import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDuckDB } from "@/lib/duckdb";
import os from "os";

/**
 * Public liveness probe (Docker HEALTHCHECK, load balancers). It answers anonymous
 * callers, so it reports UP/DOWN only: error text and host details go to the server log.
 * Signed-in users get those from /api/health-monitor.
 */
export async function GET() {
  const startTime = Date.now();
  const checks: Record<string, { status: "UP" | "DOWN" }> = {};

  const probe = async (name: string, run: () => Promise<unknown>) => {
    try {
      await run();
      checks[name] = { status: "UP" };
    } catch (err) {
      console.error(`[Health] ${name} check failed:`, err);
      checks[name] = { status: "DOWN" };
    }
  };

  await probe("postgres", () => prisma.$queryRaw`SELECT 1`);
  await probe("duckdb", () => getDuckDB());

  const usedMemRatio = 1 - os.freemem() / os.totalmem();
  checks.system = { status: usedMemRatio < 0.95 ? "UP" : "DOWN" };

  const isHealthy = Object.values(checks).every((c) => c.status === "UP");

  return NextResponse.json(
    {
      status: isHealthy ? "HEALTHY" : "UNHEALTHY",
      timestamp: new Date().toISOString(),
      totalLatencyMs: Date.now() - startTime,
      checks,
    },
    { status: isHealthy ? 200 : 503 }
  );
}
