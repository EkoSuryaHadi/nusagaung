import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadTable } from "@/lib/table-access";
import prisma from "@/lib/prisma";

/**
 * Get data lineage graph
 * Returns nodes (tables) and edges (lineage connections)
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

    // Get all lakehouse tables
    const tables = await prisma.lakehouseTable.findMany({
      where: { tenantId: session.tenantId ?? -1 },
      select: {
        layer: true,
        tableName: true,
        displayName: true,
        rowsCount: true,
        qualityScore: true,
        qualityDetails: true,
      },
      orderBy: [{ layer: "asc" }, { tableName: "asc" }],
    });

    // Get lineage connections
    const lineageWhere = layer && table
      ? {
          OR: [
            { sourceLayer: layer, sourceTable: table },
            { targetLayer: layer, targetTable: table },
          ],
        }
      : {};

    const lineage = await prisma.dataLineage.findMany({
      where: lineageWhere,
      select: {
        id: true,
        sourceLayer: true,
        sourceTable: true,
        targetLayer: true,
        targetTable: true,
        pipelineId: true,
        transform: true,
      },
    });

    // Build nodes for graph visualization
    const nodes = tables.map((t) => ({
      id: `${t.layer}:${t.tableName}`,
      layer: t.layer,
      tableName: t.tableName,
      displayName: t.displayName,
      rowsCount: t.rowsCount,
      // Kolomnya berisi 100 secara bawaan; tanpa detail berarti tabel belum pernah diaudit.
      qualityScore: t.qualityDetails ? t.qualityScore : null,
    }));

    // Build edges for graph visualization
    const own = new Set(nodes.map((n) => n.id));
    const visible = lineage.filter(
      (l) => own.has(`${l.sourceLayer}:${l.sourceTable}`) && own.has(`${l.targetLayer}:${l.targetTable}`)
    );
    const edges = visible.map((l) => ({
      id: `edge:${l.id}`,
      source: `${l.sourceLayer}:${l.sourceTable}`,
      target: `${l.targetLayer}:${l.targetTable}`,
      pipelineId: l.pipelineId,
      transform: l.transform ? JSON.parse(l.transform) : null,
    }));

    return NextResponse.json({ nodes, edges });
  } catch (error: any) {
    console.error("[Lineage API] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch lineage" },
      { status: 500 }
    );
  }
}

/**
 * Create new lineage connection
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { sourceLayer, sourceTable, targetLayer, targetTable, pipelineId, transform } = body;

    const allowed =
      (await canReadTable(sourceLayer, sourceTable, session.tenantId)) &&
      (await canReadTable(targetLayer, targetTable, session.tenantId));
    if (!allowed) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }

    const lineage = await prisma.dataLineage.create({
      data: {
        sourceLayer,
        sourceTable,
        targetLayer,
        targetTable,
        pipelineId,
        transform: transform ? JSON.stringify(transform) : null,
      },
    });

    return NextResponse.json({ lineage }, { status: 201 });
  } catch (error: any) {
    console.error("[Lineage API] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to create lineage" },
      { status: 500 }
    );
  }
}
