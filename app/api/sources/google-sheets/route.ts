import { NextRequest, NextResponse } from "next/server";
import { promoteBronzeToSilver } from "@/lib/silver-promoter";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { parse } from "csv-parse/sync";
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

    // Extract Spreadsheet ID
    const sheetIdMatch = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!sheetIdMatch) {
      return NextResponse.json(
        {
          error:
            "Format link Google Sheets tidak valid. Pastikan format link seperti: https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit",
        },
        { status: 400 }
      );
    }

    const spreadsheetId = sheetIdMatch[1];

    // Extract GID (sheet tab id)
    const gidMatch = url.match(/[#&?]gid=([0-9]+)/);
    const gid = gidMatch ? gidMatch[1] : "0";

    // Export link for CSV format
    const exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;

    // Fetch the CSV directly
    const fetchRes = await fetch(exportUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; GaungNusa-Lakehouse/1.0)",
        Accept: "text/csv,text/plain,*/*",
      },
    });

    if (!fetchRes.ok) {
      return NextResponse.json(
        {
          error: `Gagal mengakses Google Spreadsheet (HTTP ${fetchRes.status}). Pastikan hak akses diatur ke "Siapa saja yang memiliki link dapat melihat" (Anyone with the link can view).`,
        },
        { status: 400 }
      );
    }

    const csvText = await fetchRes.text();

    // Check if Google returned a login HTML page instead of CSV
    if (
      csvText.trim().startsWith("<!DOCTYPE html") ||
      csvText.includes("accounts.google.com") ||
      csvText.includes("<html")
    ) {
      return NextResponse.json(
        {
          error:
            "Spreadsheet bersifat privat. Silakan ubah izin berbagi Google Sheets ke 'Siapa saja yang memiliki link dapat melihat' (General access: Anyone with the link).",
        },
        { status: 400 }
      );
    }

    // Parse CSV to validate and count rows & columns
    const records = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }) as Record<string, any>[];

    const columns = records.length > 0 ? Object.keys(records[0]) : [];

    if (columns.length === 0) {
      return NextResponse.json(
        { error: "Spreadsheet kosong atau tidak memiliki baris header yang valid." },
        { status: 400 }
      );
    }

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
      rows: records.length,
      columnsCount: columns.length,
      columns,
      preview: records.slice(0, 5),
    });
  } catch (err: any) {
    console.error("[GOOGLE-SHEETS] Ingestion error:", err);
    return NextResponse.json(
      { error: err.message || "Gagal mengimpor Google Sheet" },
      { status: 500 }
    );
  }
}
