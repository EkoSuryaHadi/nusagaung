import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeIdentifier, sanitizeLayer } from "@/lib/queryGuard";
import { logAudit } from "@/lib/audit";
import { shouldMaskForRole } from "@/lib/masking";
import { STREAM_FORMATS, streamTable, type StreamFormat } from "@/lib/table-stream";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ layer: string; table: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { layer: rawLayer, table: rawTable } = await params;
    const layer = sanitizeLayer(rawLayer);
    const table = sanitizeIdentifier(rawTable).toLowerCase();

    // Multi-tenant ownership verification
    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: layer.toUpperCase(),
        tableName: table,
        ...(session.tenantId ? { tenantId: session.tenantId } : {}),
      },
    });
    if (!tableMeta) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const wanted = (searchParams.get("format") || "csv").toLowerCase();
    const format = (Object.hasOwn(STREAM_FORMATS, wanted) ? wanted : "csv") as StreamFormat;
    const rawLimit = parseInt(searchParams.get("limit") || "", 10);
    const limit = rawLimit > 0 ? rawLimit : null;

    // Record Audit Log asynchronously
    logAudit({
      userId: session.userId,
      tenantId: session.tenantId,
      action: "EXPORT",
      resource: "LakehouseTable",
      details: { layer, table, format, limit: limit ?? "all" },
      ipAddress: request.headers.get("x-forwarded-for") || undefined,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    const response = await streamTable({ layer, table, format, limit, maskPii: shouldMaskForRole(session.role) });
    return response ?? NextResponse.json({ error: "Table not found" }, { status: 404 });
  } catch (error: any) {
    console.error("[Export API] Error exporting table:", error);
    return NextResponse.json({ error: error.message || "Export failed" }, { status: 500 });
  }
}
