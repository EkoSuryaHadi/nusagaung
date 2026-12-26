import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { readScope, redactSource } from "@/lib/read-scope";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { spawn } from "child_process";

function ingestToBronze(
  filePath: string,
  sourceId: number,
  fileSize: number,
  tableName: string,
  sheetName?: string
): Promise<{
  success: boolean;
  tableName: string;
  rows: number;
  columns: { name: string; type: string }[];
  error?: string;
}> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "worker", "etl_runner.py");
    const pythonCmd = process.env.PYTHON_PATH || (process.platform === "win32" ? "python" : "python3");

    const args = [
      scriptPath,
      "--ingest-bronze",
      filePath,
      String(sourceId),
      String(fileSize),
      tableName,
    ];
    if (sheetName) {
      args.push(sheetName);
    }

    const proc = spawn(pythonCmd, args, {
      env: { ...process.env },
      timeout: 300000,
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    proc.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });

    proc.on("close", (code: number | null) => {
      try {
        const lines = stdout.split("\n");
        const jsonLine = lines.filter((l) => l.trim().startsWith("{")).pop() || "{}";
        const result = JSON.parse(jsonLine);
        if (result.success) {
          resolve({
            success: true,
            tableName: result.tableName || tableName,
            rows: result.rows || 0,
            columns: result.columns || [],
          });
        } else {
          resolve({
            success: false,
            tableName,
            rows: 0,
            columns: [],
            error: result.error || stderr || "Bronze ingestion failed",
          });
        }
      } catch {
        resolve({
          success: code === 0,
          tableName,
          rows: 0,
          columns: [],
          error: stderr || undefined,
        });
      }
    });

    proc.on("error", (err) => {
      resolve({ success: false, tableName, rows: 0, columns: [], error: err.message });
    });
  });
}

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

    // Parse file to count rows and columns
    let rowsCount = 0;
    let columnsCount = 0;
    let selectedSheet: string | undefined;
    try {
      if (fileType === "EXCEL") {
        const workbook = XLSX.read(buffer, { type: "buffer" });
        selectedSheet =
          requestedSheet && workbook.SheetNames.includes(requestedSheet)
            ? requestedSheet
            : workbook.SheetNames[0];
        const targetSheet = selectedSheet ? workbook.Sheets[selectedSheet] : undefined;
        const data = targetSheet ? (XLSX.utils.sheet_to_json(targetSheet, { header: 1 }) as any[][]) : [];
        rowsCount = Math.max(0, data.length - 1); // minus header row
        columnsCount = data.length > 0 ? (data[0] as any[]).length : 0;
      } else {
        const content = buffer.toString("utf-8");
        const records = parse(content, {
          columns: true,
          skip_empty_lines: true,
          relax_column_count: true,
          relax_quotes: true,
        });
        const typed = records as any[];
        rowsCount = typed.length;
        columnsCount = typed.length > 0 ? Object.keys(typed[0]).length : 0;
      }
    } catch (e) {
      // Parsing failed, still save the file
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
        rowsCount,
        columnsCount,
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

    // Perform Bronze Ingestion
    const bronzeResult = await ingestToBronze(
      fileName,
      source.id,
      buffer.length,
      targetBronzeTable,
      selectedSheet
    );

    let finalRowsCount = rowsCount;
    let finalColumnsCount = columnsCount;
    let bronzeTableName = targetBronzeTable;

    if (bronzeResult.success) {
      bronzeTableName = bronzeResult.tableName || targetBronzeTable;
      finalRowsCount = bronzeResult.rows || rowsCount;
      const columnsJson = JSON.stringify(bronzeResult.columns || []);
      finalColumnsCount = (bronzeResult.columns || []).length || columnsCount;

      // Upsert LakehouseTable for BRONZE layer
      await prisma.lakehouseTable.upsert({
        where: {
          layer_tableName: {
            layer: "BRONZE",
            tableName: bronzeTableName,
          },
        },
        update: {
          rowsCount: finalRowsCount,
          schema: columnsJson,
          sizeBytes: buffer.length,
          updatedAt: new Date(),
        },
        create: {
          layer: "BRONZE",
          tableName: bronzeTableName,
          displayName: `${name} (Raw)`,
          description: `Raw data ingested from uploaded file ${file.name}`,
          schema: columnsJson,
          rowsCount: finalRowsCount,
          sizeBytes: buffer.length,
          ...(session.tenantId ? { tenantId: session.tenantId } : {}),
        },
      });

      await prisma.dataSource.update({
        where: { id: source.id },
        data: {
          status: "SYNCED",
          rowsCount: finalRowsCount,
          columnsCount: finalColumnsCount,
        },
      });

      // Auto-profile Bronze table quality right after ingestion
      let qualityReport = null;
      let silverPromotion = null;
      try {
        const { profileLakehouseTable } = await import("@/lib/data-quality");
        qualityReport = await profileLakehouseTable("bronze", bronzeTableName, session.tenantId);
      } catch (profErr) {
        console.warn("[SOURCES] Bronze auto-profiling skipped:", profErr);
      }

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
        rowsCount: finalRowsCount,
        columnsCount: finalColumnsCount,
        bronzeTable: bronzeTableName,
        quality: qualityReport,
        silverPromotion,
      });
    } else {
      await prisma.dataSource.update({
        where: { id: source.id },
        data: { status: "ERROR" },
      });
    }

    return NextResponse.json({
      ...source,
      status: bronzeResult.success ? "SYNCED" : "ERROR",
      rowsCount: finalRowsCount,
      columnsCount: finalColumnsCount,
      bronzeTable: bronzeTableName,
    });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
