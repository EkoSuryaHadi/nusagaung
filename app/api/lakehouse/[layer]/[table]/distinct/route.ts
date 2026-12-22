import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadTable } from "@/lib/table-access";
import { validateIdentifier } from "@/lib/queryGuard";
import { applyRoleMasking } from "@/lib/masking";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ layer: string; table: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { layer, table } = await params;
  const layerLower = layer.toLowerCase();
  const tableLower = table.toLowerCase();
  const column = req.nextUrl.searchParams.get("column");
  const rawLimit = parseInt(req.nextUrl.searchParams.get("limit") || "100", 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 1000) : 100;

  if (!column) return NextResponse.json({ error: "column is required" }, { status: 400 });
  try {
    validateIdentifier(column, "column");
  } catch {
    return NextResponse.json({ error: "Invalid column" }, { status: 400 });
  }
  if (!(await canReadTable(layerLower, tableLower, session.tenantId))) {
    return NextResponse.json({ error: "Table not found" }, { status: 404 });
  }

  try {
    const query = `SELECT DISTINCT "${column}" FROM "${layerLower}"."${tableLower}" WHERE "${column}" IS NOT NULL ORDER BY "${column}" LIMIT ${limit}`;
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(query);
    // Rows keep the column name so PII masking can recognise it.
    const values = applyRoleMasking(rows as Record<string, unknown>[], session.role).rows.map((r) => r[column]);
    return NextResponse.json({ values, sql: query });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
