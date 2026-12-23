import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScope } from "@/lib/read-scope";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenantId = session.tenantId ?? -1;

  const [silverCount, bronzeCount, goldCount, recentPipelines, recentSources] = await Promise.all([
    prisma.lakehouseTable.count({ where: { layer: "SILVER", tenantId } }),
    prisma.lakehouseTable.count({ where: { layer: "BRONZE", tenantId } }),
    prisma.lakehouseTable.count({ where: { layer: "GOLD", tenantId } }),
    prisma.pipeline.findMany({
      where: readScope(session),
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, name: true, status: true, updatedAt: true },
    }),
    prisma.dataSource.findMany({
      where: readScope(session),
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, name: true, type: true, createdAt: true },
    }),
  ]);

  return NextResponse.json({
    session,
    counts: { bronze: bronzeCount, silver: silverCount, gold: goldCount },
    recentPipelines,
    recentSources,
  });
}
