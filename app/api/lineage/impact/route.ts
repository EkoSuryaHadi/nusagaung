import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadTable } from "@/lib/table-access";
import prisma from "@/lib/prisma";

/**
 * Get impact analysis for a table
 * Returns all downstream tables that would be affected if this table is deleted/modified
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const layer = searchParams.get("layer");
    const table = searchParams.get("table");

    if (!layer || !table) {
      return NextResponse.json(
        { error: "layer and table parameters required" },
        { status: 400 }
      );
    }

    if (!(await canReadTable(layer, table, session.tenantId))) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }
    const ownTables = await prisma.lakehouseTable.findMany({
      where: { tenantId: session.tenantId },
      select: { layer: true, tableName: true },
    });
    const own = new Set(ownTables.map((t) => `${t.layer}:${t.tableName}`));

    // BFS to find all downstream tables
    const downstream: Array<{
      layer: string;
      tableName: string;
      path: string[];
      pipelineId: number | null;
    }> = [];

    const visited = new Set<string>();
    const queue: Array<{ layer: string; tableName: string; path: string[] }> = [
      { layer, tableName: table, path: [`${layer}:${table}`] },
    ];

    while (queue.length > 0) {
      const current = queue.shift()!;
      const currentKey = `${current.layer}:${current.tableName}`;

      if (visited.has(currentKey)) continue;
      visited.add(currentKey);

      // Find direct downstream connections
      const connections = await prisma.dataLineage.findMany({
        where: {
          sourceLayer: current.layer,
          sourceTable: current.tableName,
        },
        select: {
          targetLayer: true,
          targetTable: true,
          pipelineId: true,
        },
      });

      for (const conn of connections.filter((c) => own.has(`${c.targetLayer}:${c.targetTable}`))) {
        const targetKey = `${conn.targetLayer}:${conn.targetTable}`;
        downstream.push({
          layer: conn.targetLayer,
          tableName: conn.targetTable,
          path: [...current.path, targetKey],
          pipelineId: conn.pipelineId,
        });

        queue.push({
          layer: conn.targetLayer,
          tableName: conn.targetTable,
          path: [...current.path, targetKey],
        });
      }
    }

    // Find upstream tables
    const upstream: Array<{
      layer: string;
      tableName: string;
      pipelineId: number | null;
    }> = [];

    const upstreamVisited = new Set<string>();
    const upstreamQueue = [{ layer, tableName: table }];

    while (upstreamQueue.length > 0) {
      const current = upstreamQueue.shift()!;
      const currentKey = `${current.layer}:${current.tableName}`;

      if (upstreamVisited.has(currentKey)) continue;
      upstreamVisited.add(currentKey);

      const connections = await prisma.dataLineage.findMany({
        where: {
          targetLayer: current.layer,
          targetTable: current.tableName,
        },
        select: {
          sourceLayer: true,
          sourceTable: true,
          pipelineId: true,
        },
      });

      for (const conn of connections.filter((c) => own.has(`${c.sourceLayer}:${c.sourceTable}`))) {
        upstream.push({
          layer: conn.sourceLayer,
          tableName: conn.sourceTable,
          pipelineId: conn.pipelineId,
        });

        upstreamQueue.push({
          layer: conn.sourceLayer,
          tableName: conn.sourceTable,
        });
      }
    }

    return NextResponse.json({
      table: { layer, tableName: table },
      downstream,
      upstream,
      impactCount: downstream.length,
    });
  } catch (error: any) {
    console.error("[Impact Analysis API] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to analyze impact" },
      { status: 500 }
    );
  }
}
