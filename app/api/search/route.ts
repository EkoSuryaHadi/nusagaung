import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScope } from "@/lib/read-scope";

const PER_TYPE = 5;

export interface SearchResult {
  type: "table" | "pipeline" | "source" | "dashboard";
  title: string;
  subtitle: string;
  href: string;
}

/** Pencarian untuk palet perintah: tabel, pipeline, sumber data, dan dashboard milik tenant. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ results: [] });

  const match = { contains: q, mode: "insensitive" as const };
  const named = {
    where: { ...readScope(session), name: match },
    orderBy: { updatedAt: "desc" as const },
    take: PER_TYPE,
  };

  try {
    const [tables, pipelines, sources, dashboards] = await Promise.all([
      prisma.lakehouseTable.findMany({
        where: { tenantId: session.tenantId ?? -1, OR: [{ tableName: match }, { displayName: match }] },
        select: { layer: true, tableName: true, displayName: true },
        orderBy: { updatedAt: "desc" },
        take: PER_TYPE,
      }),
      prisma.pipeline.findMany({ ...named, select: { id: true, name: true } }),
      prisma.dataSource.findMany({ ...named, select: { id: true, name: true, type: true } }),
      prisma.dashboard.findMany({ ...named, select: { id: true, name: true } }),
    ]);

    const results: SearchResult[] = [
      ...tables.map((t): SearchResult => {
        const layer = t.layer.toLowerCase();
        return {
          type: "table",
          title: t.displayName,
          subtitle: `${layer}.${t.tableName}`,
          href: `/lakehouse/${layer}/${encodeURIComponent(t.tableName)}`,
        };
      }),
      ...pipelines.map((p): SearchResult => ({ type: "pipeline", title: p.name, subtitle: "Pipeline", href: `/pipelines/${p.id}` })),
      ...sources.map((s): SearchResult => ({ type: "source", title: s.name, subtitle: `Sumber data ${s.type}`, href: `/sources/${s.id}` })),
      ...dashboards.map((d): SearchResult => ({ type: "dashboard", title: d.name, subtitle: "Dashboard", href: `/dashboards/${d.id}` })),
    ];
    return NextResponse.json({ results });
  } catch (e) {
    console.error("[SEARCH API ERROR]", e);
    return NextResponse.json({ error: "Pencarian gagal." }, { status: 500 });
  }
}
