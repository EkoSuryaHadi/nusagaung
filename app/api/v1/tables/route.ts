import { NextRequest, NextResponse } from "next/server";
import { authorizeDataApi } from "@/lib/data-api";
import { prisma } from "@/lib/prisma";

const parseColumns = (schema: string) => {
  try {
    return JSON.parse(schema || "[]");
  } catch {
    return [];
  }
};

/** Lists the Silver and Gold tables the key can read. */
export async function GET(req: NextRequest) {
  const caller = await authorizeDataApi(req);
  if (caller instanceof NextResponse) return caller;
  const tables = await prisma.lakehouseTable.findMany({
    where: { tenantId: caller.tenantId, layer: { in: ["SILVER", "GOLD"] } },
    orderBy: [{ layer: "asc" }, { tableName: "asc" }],
  });
  return NextResponse.json({
    tables: tables.map((t) => ({
      layer: t.layer.toLowerCase(),
      table: t.tableName,
      name: t.displayName,
      rows: t.rowsCount,
      qualityScore: t.qualityScore,
      updatedAt: t.updatedAt,
      columns: parseColumns(t.schema),
      url: `/api/v1/tables/${t.layer.toLowerCase()}/${encodeURIComponent(t.tableName)}`,
    })),
  });
}
