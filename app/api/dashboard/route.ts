import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScope } from "@/lib/read-scope";
import { buildAttention, QUALITY_CLEAN } from "@/lib/attention";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenantId = session.tenantId ?? -1;
  const scope = readScope(session);
  const latestRun = {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: { status: true, createdAt: true, errorMessage: true },
  };

  const [silverCount, bronzeCount, goldCount, recentPipelines, recentSources, failingCandidates, brokenSources, lowQualityTables] =
    await Promise.all([
      prisma.lakehouseTable.count({ where: { layer: "SILVER", tenantId } }),
      prisma.lakehouseTable.count({ where: { layer: "BRONZE", tenantId } }),
      prisma.lakehouseTable.count({ where: { layer: "GOLD", tenantId } }),
      prisma.pipeline.findMany({
        where: scope,
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, name: true, status: true, updatedAt: true, runs: latestRun },
      }),
      prisma.dataSource.findMany({
        where: scope,
        orderBy: { createdAt: "desc" },
        take: 3,
        select: { id: true, name: true, type: true, createdAt: true },
      }),
      // Pernah gagal; buildAttention lalu menyaring yang eksekusi TERAKHIRNYA gagal.
      prisma.pipeline.findMany({
        where: { ...scope, runs: { some: { status: "FAILED" } } },
        select: { id: true, name: true, runs: latestRun },
      }),
      prisma.dataSource.findMany({
        where: { ...scope, status: "ERROR" },
        select: { id: true, name: true },
      }),
      prisma.lakehouseTable.findMany({
        where: { tenantId, qualityScore: { lt: QUALITY_CLEAN }, qualityDetails: { not: null } },
        select: { layer: true, tableName: true, displayName: true, qualityScore: true, qualityDetails: true },
      }),
    ]);

  const attention = buildAttention({
    pipelines: failingCandidates,
    sources: brokenSources,
    tables: lowQualityTables,
  });

  return NextResponse.json({
    session,
    counts: { bronze: bronzeCount, silver: silverCount, gold: goldCount },
    attention: attention.slice(0, 5),
    attentionTotal: attention.length,
    recentPipelines: recentPipelines.map(({ runs, ...p }) => ({
      ...p,
      lastRun: runs[0] ? { status: runs[0].status, createdAt: runs[0].createdAt } : null,
    })),
    recentSources,
  });
}
