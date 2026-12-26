import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { readScope, redactSource } from "@/lib/read-scope";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import * as XLSX from "xlsx";
import { ingestToBronze } from "@/lib/bronze-ingest";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sources = await prisma.dataSource.findMany({
    where: readScope(session),
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(
    sources.map((s) => ({ ...redactSource(s, session.userId), isOwner: s.userId === session.userId }))
  );
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const name = formData.get("name") as string | null;

    if (!file || !name) {
      return NextResponse.json({ error: "File and name are required" }, { status: 400 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["csv", "xlsx", "xls"].includes(ext)) {
      return NextResponse.json({ error: "Only CSV and Excel (.xlsx, .xls) files are accepted" }, { status: 400 });
    }

    const fileType = ext === "csv" ? "CSV" : "EXCEL";

    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });

    const fileName = `${Date.now()}_${file.name}`;
    const filePath = path.join(uploadDir, fileName);

    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, buffer);

    const requestedSheet = String(formData.get("sheetName") || "").trim();

    let selectedSheet: string | undefined;
    if (fileType === "EXCEL") {
      try {
        const { SheetNames } = XLSX.read(buffer, { type: "buffer", bookSheets: true });
        selectedSheet = requestedSheet && SheetNames.includes(requestedSheet) ? requestedSheet : SheetNames[0];
      } catch {
        // The loader reports an unreadable workbook.
      }
    }

    const source = await prisma.dataSource.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name,
        type: fileType,
        fileName: file.name,
        fileSize: buffer.length,
        filePath: fileName,
        status: "UPLOADING",
        config: JSON.stringify({
          originalName: file.name,
          ...(selectedSheet ? { sheetName: selectedSheet } : {}),
        }),
      },
    });

    const sanitizedName = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    const targetBronzeTable = await resolveTableName(
      "BRONZE",
      sanitizedName ? `raw_${sanitizedName}` : `csv_${source.id}`,
      session.tenantId
    );

    const bronzeResult = await ingestToBronze(
      fileName,
      source.id,
      buffer.length,
      targetBronzeTable,
      session.tenantId,
      {
        sheetName: selectedSheet,
        displayName: `${name} (Raw)`,
        description: `Raw data ingested from uploaded file ${file.name}`,
      }
    );
    const bronzeTableName = bronzeResult.tableName;

    if (bronzeResult.success) {
      const counts = { rowsCount: bronzeResult.totalRows, columnsCount: bronzeResult.columns.length };
      await prisma.dataSource.update({
        where: { id: source.id },
        data: { status: "SYNCED", ...counts },
      });

      let silverPromotion = null;
      const autoPromoteFlag =
        String(formData.get("autoPromoteToSilver") || "").toLowerCase() === "true";
      const promoteMode =
        String(formData.get("promoteMode") || "").toLowerCase() === "strict"
          ? "strict"
          : "clean_and_split";
      if (autoPromoteFlag) {
        try {
          const { promoteBronzeToSilver } = await import("@/lib/silver-promoter");
          silverPromotion = await promoteBronzeToSilver(bronzeTableName, {
            mode: promoteMode,
            tenantId: session.tenantId,
          });
        } catch (promErr) {
          console.warn("[SOURCES] Auto-promote to Silver skipped:", promErr);
        }
      }

      return NextResponse.json({
        ...source,
        status: "SYNCED",
        ...counts,
        rejectedRows: bronzeResult.rejectedRows,
        bronzeTable: bronzeTableName,
        quality: bronzeResult.quality ?? null,
        silverPromotion,
      });
    }

    await prisma.dataSource.update({
      where: { id: source.id },
      data: { status: "ERROR" },
    });
    return NextResponse.json({
      ...source,
      status: "ERROR",
      error: bronzeResult.error,
      bronzeTable: bronzeTableName,
    });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
