import { NextRequest, NextResponse } from "next/server";
import { getDuckDBStats, queryDuckDB } from "@/lib/duckdb";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import os from "os";
import fs from "fs";
import path from "path";

function getDirSizeBytes(dirPath: string): number {
  try {
    if (!fs.existsSync(dirPath)) return 0;
    let total = 0;
    const files = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const f of files) {
      const fullPath = path.join(dirPath, f.name);
      if (f.isDirectory()) {
        total += getDirSizeBytes(fullPath);
      } else if (f.isFile()) {
        total += fs.statSync(fullPath).size;
      }
    }
    return total;
  } catch {
    return 0;
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();

  // 1. DuckDB Engine Stats
  let duckdbStats: any = {};
  let duckdbStatus = "DOWN";
  let duckdbLatency = 0;
  try {
    const dStart = Date.now();
    const stats = await getDuckDBStats();
    await queryDuckDB("SELECT 1 AS health_check;");
    duckdbLatency = Date.now() - dStart;
    duckdbStatus = "UP";

    const resolvedTemp = path.resolve(stats.tempDir);
    const spillSizeBytes = getDirSizeBytes(resolvedTemp);

    duckdbStats = {
      ...stats,
      status: duckdbStatus,
      latencyMs: duckdbLatency,
      spillSizeBytes,
      spillSizeFormatted: (spillSizeBytes / (1024 * 1024)).toFixed(2) + " MB",
    };
  } catch (err: any) {
    duckdbStats = { status: "DOWN", error: err.message };
  }

  // 2. PostgreSQL Status
  let pgStatus = "DOWN";
  let pgLatency = 0;
  try {
    const pStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    pgLatency = Date.now() - pStart;
    pgStatus = "UP";
  } catch {}

  // 3. System Resources
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const usedMemPct = Math.round((usedMem / totalMem) * 100);

  // 4. MinIO S3 Lakehouse Status (real HTTP health ping)
  const minioEndpoint = process.env.MINIO_ENDPOINT || "localhost";
  const minioPort = process.env.MINIO_PORT || "9000";
  const minioProto = process.env.MINIO_USE_SSL === "true" ? "https" : "http";
  let minioStatus = "DOWN";
  let minioLatencyMs = 0;
  try {
    const mStart = Date.now();
    const minioRes = await fetch(`${minioProto}://${minioEndpoint}:${minioPort}/minio/health/live`, {
      method: "GET",
      signal: AbortSignal.timeout(2000),
    });
    minioLatencyMs = Date.now() - mStart;
    if (minioRes.ok) {
      minioStatus = "UP";
    }
  } catch {
    minioStatus = "DOWN";
  }

  return NextResponse.json({
    status: duckdbStatus === "UP" && pgStatus === "UP" ? "HEALTHY" : "DEGRADED",
    timestamp: new Date().toISOString(),
    totalLatencyMs: Date.now() - startTime,
    duckdb: duckdbStats,
    postgres: {
      status: pgStatus,
      latencyMs: pgLatency,
    },
    system: {
      platform: os.platform(),
      cpus: os.cpus().length,
      totalMemoryMb: Math.round(totalMem / (1024 * 1024)),
      freeMemoryMb: Math.round(freeMem / (1024 * 1024)),
      usedMemoryPct: usedMemPct,
      uptimeSeconds: Math.round(process.uptime()),
    },
    minio: {
      endpoint: `${minioEndpoint}:${minioPort}`,
      buckets: [
        process.env.MINIO_BUCKET_BRONZE || "gaungnusa-bronze",
        process.env.MINIO_BUCKET_SILVER || "gaungnusa-silver",
        process.env.MINIO_BUCKET_GOLD || "gaungnusa-gold",
      ],
      status: minioStatus,
      latencyMs: minioLatencyMs,
    },
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: ADMIN role required." }, { status: 403 });
  }

  try {
    const body = await req.json();
    if (body.action === "clear-spill") {
      const stats = await getDuckDBStats();
      const resolvedTemp = path.resolve(stats.tempDir);
      if (fs.existsSync(resolvedTemp)) {
        const files = fs.readdirSync(resolvedTemp);
        let removed = 0;
        for (const file of files) {
          try {
            fs.unlinkSync(path.join(resolvedTemp, file));
            removed++;
          } catch {}
        }
        return NextResponse.json({
          success: true,
          message: `Cleared ${removed} temporary spill files from ${resolvedTemp}`,
        });
      }
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
