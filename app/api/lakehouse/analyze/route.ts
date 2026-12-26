import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { analyzeSilverTable } from "@/lib/data-analyst/agent";
import { prisma } from "@/lib/prisma";
import { validateIdentifier } from "@/lib/queryGuard";

/** Runs the data analyst on a cleaned (silver) table of the caller's tenant. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json().catch(() => null);
    const table = validateIdentifier(body?.table, "Table name");
    const meta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: "SILVER",
        tableName: table,
        ...(session.tenantId ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] } : {}),
      },
      select: { displayName: true, qualityScore: true },
    });
    if (!meta) return NextResponse.json({ error: "Tabel tidak ditemukan untuk tenant Anda" }, { status: 404 });

    const name = String(body?.name ?? "").trim().slice(0, 120) || meta.displayName || table;
    return NextResponse.json(
      await analyzeSilverTable({ table, name, tenantId: session.tenantId, qualityScore: meta.qualityScore })
    );
  } catch (err: unknown) {
    if (err instanceof TypeError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[DATA-ANALYST]", err);
    return NextResponse.json({ error: "Analisis otomatis gagal. Data yang sudah dibersihkan tetap bisa dipakai." }, { status: 500 });
  }
}
