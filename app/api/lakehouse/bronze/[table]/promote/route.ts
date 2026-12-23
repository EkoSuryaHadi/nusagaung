import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier } from "@/lib/queryGuard";
import { promoteBronzeToSilver } from "@/lib/silver-promoter";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ table: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { table: rawTable } = await params;
    const tableName = validateIdentifier(rawTable, "Table name");

    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: "BRONZE",
        tableName,
        ...(session.tenantId
          ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] }
          : {}),
      },
    });

    if (!tableMeta) {
      return NextResponse.json(
        { error: "Tabel Bronze tidak ditemukan untuk tenant Anda" },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      targetTable,
      mode = "clean_and_split",
      minScore = 95,
      deduplicate = true,
      dropNullKeys = true,
      filterOutliers = true,
      filterInvalidTimestamps = true,
      dryRun = false,
    } = body ?? {};

    const result = await promoteBronzeToSilver(tableName, {
      targetTable: targetTable ? String(targetTable) : undefined,
      mode: mode === "strict" ? "strict" : "clean_and_split",
      minScore: Number(minScore) || 95,
      deduplicate: Boolean(deduplicate),
      dropNullKeys: Boolean(dropNullKeys),
      filterOutliers: Boolean(filterOutliers),
      filterInvalidTimestamps: Boolean(filterInvalidTimestamps),
      dryRun: Boolean(dryRun),
      tenantId: session.tenantId,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal mempromosikan tabel ke Silver";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
