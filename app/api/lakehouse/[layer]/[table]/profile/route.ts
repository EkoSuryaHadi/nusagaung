import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { profileLakehouseTable } from "@/lib/data-quality";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ layer: string; table: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { layer: rawLayer, table: rawTable } = await params;
    const layer = validateLayer(rawLayer);
    const tableName = validateIdentifier(rawTable, "Table name");

    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: layer.toUpperCase(),
        tableName,
        ...(session.tenantId
          ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] }
          : {}),
      },
    });

    if (!tableMeta) {
      return NextResponse.json(
        { error: "Tabel tidak ditemukan untuk tenant Anda" },
        { status: 404 }
      );
    }

    const report = await profileLakehouseTable(layer, tableName, session.tenantId);

    return NextResponse.json({
      success: true,
      layer,
      tableName,
      report,
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal memindai kualitas data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
