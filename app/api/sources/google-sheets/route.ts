import { NextRequest, NextResponse } from "next/server";
import { promoteBronzeToSilver } from "@/lib/silver-promoter";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { downloadGoogleSheet, GoogleSheetError } from "@/lib/google-sheets";
import { ingestToBronze } from "@/lib/bronze-ingest";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { url, name } = body;

    if (!url || typeof url !== "string" || !url.trim()) {
      return NextResponse.json({ error: "URL Google Sheets wajib diisi" }, { status: 400 });
    }

    const { spreadsheetId, gid, exportUrl, csv: csvText, records, columns } = await downloadGoogleSheet(url);

    // Save CSV to uploads directory
    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });

    const baseName = (name || `Google_Sheet_${spreadsheetId.slice(0, 6)}`)
      .trim()
      .replace(/[^a-zA-Z0-9_\- ]/g, "");
    const fileName = `${Date.now()}_gs_${baseName.replace(/\s+/g, "_")}.csv`;
    const filePath = path.join(uploadDir, fileName);

    await writeFile(filePath, Buffer.from(csvText, "utf-8"));

    // Prepare clean Bronze table name
    let bronzeTable = `bronze_gs_${baseName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    if (/^[0-9]/.test(bronzeTable)) bronzeTable = "t_" + bronzeTable;
    bronzeTable = await resolveTableName("BRONZE", bronzeTable, session.tenantId);

    // Create DataSource record
    const source = await prisma.dataSource.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name: baseName,
        type: "GOOGLE_SHEETS",
        config: JSON.stringify({
          sheetUrl: url,
          spreadsheetId,
          gid,
          exportUrl,
          bronzeTable,
          autoPromoteToSilver: true,
          importedAt: new Date().toISOString(),
        }),
        fileName,
        fileSize: Buffer.byteLength(csvText, "utf-8"),
        filePath: fileName,
        status: "ACTIVE",
        rowsCount: records.length,
        columnsCount: columns.length,
        lastSyncAt: new Date(),
      },
    });

    // Ingest into Bronze Lakehouse layer
    const bronzeResult = await ingestToBronze(
      filePath,
      source.id,
      Buffer.byteLength(csvText, "utf-8"),
      bronzeTable,
      session.tenantId
    );
    if (!bronzeResult.success) {
      await prisma.dataSource.update({ where: { id: source.id }, data: { status: "ERROR" } });
      throw new Error("Isi Google Sheet tidak bisa diproses. Coba lagi sebentar lagi.");
    }

    let silverPromotion = null;
    try {
      silverPromotion = await promoteBronzeToSilver(bronzeResult.tableName, { tenantId: session.tenantId });
    } catch (promErr) {
      console.warn("[GOOGLE-SHEETS] Automatic cleaning failed:", promErr);
    }

    return NextResponse.json({
      success: true,
      source,
      bronzeTable: bronzeResult.tableName,
      silverPromotion,
      rows: bronzeResult.totalRows,
      rejectedRows: bronzeResult.rejectedRows,
      columnsCount: columns.length,
      columns,
      preview: records.slice(0, 5),
    });
  } catch (err: any) {
    if (err instanceof GoogleSheetError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[GOOGLE-SHEETS] Ingestion error:", err);
    return NextResponse.json(
      { error: err.message || "Gagal mengimpor Google Sheet" },
      { status: 500 }
    );
  }
}
