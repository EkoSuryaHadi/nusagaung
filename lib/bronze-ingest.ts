import path from "path";
import { spawn } from "child_process";
import { prisma } from "@/lib/prisma";
import { profileLakehouseTable, type QualityReport } from "@/lib/data-quality";

const TIMEOUT_MS = parseInt(process.env.INGEST_TIMEOUT_MS || "1800000", 10);

export interface BronzeIngestOptions {
  sheetName?: string;
  displayName?: string;
  description?: string;
  /** Add to the existing table instead of replacing it. */
  append?: boolean;
  /** With append: first delete the rows holding this value, because the file contains them again. */
  replaceWhere?: { column: string; value: string };
}

export interface BronzeIngestResult {
  success: boolean;
  tableName: string;
  /** Rows added by this file */
  rows: number;
  /** Rows in the table afterwards */
  totalRows: number;
  /** Rows that did not fit the header; kept in Quarantine */
  rejectedRows: number;
  columns: { name: string; type: string }[];
  quality?: QualityReport;
  error?: string;
}

function runLoader(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(process.cwd(), "worker", "etl_runner.py");
    const python = process.env.PYTHON_PATH || (process.platform === "win32" ? "python" : "python3");
    const proc = spawn(python, [scriptPath, "--ingest-bronze", ...args], {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      timeout: TIMEOUT_MS,
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    proc.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });
    proc.on("close", (code) => resolve({ code, stdout, stderr }));
    proc.on("error", reject);
  });
}

/** Loads a CSV or Excel file (absolute path, or a name inside uploads/) into a Bronze table. */
export async function ingestToBronze(
  filePath: string,
  sourceId: number,
  fileSize: number,
  tableName: string,
  tenantId?: number | null,
  options: BronzeIngestOptions = {}
): Promise<BronzeIngestResult> {
  const failed = (error: string): BronzeIngestResult => ({
    success: false, tableName, rows: 0, totalRows: 0, rejectedRows: 0, columns: [], error,
  });

  try {
    const { append, replaceWhere } = options;
    const { code, stdout, stderr } = await runLoader([
      filePath,
      String(sourceId),
      String(fileSize),
      tableName,
      options.sheetName ?? "",
      JSON.stringify({ append, replaceColumn: replaceWhere?.column, replaceValue: replaceWhere?.value }),
    ]);
    const jsonLine = stdout.split("\n").filter((l) => l.trim().startsWith("{")).pop() || "{}";
    const result = JSON.parse(jsonLine);
    if (code !== 0 || !result.success) {
      return failed(result.error || stderr || "Bronze ingestion failed");
    }
    if (!result.columns?.length) return failed("File kosong atau tidak memiliki baris header.");

    const finalTable: string = result.tableName;
    // The catalog entry carries the tenant; without it the table is invisible to its owner.
    const entry = {
      rowsCount: result.total,
      schema: JSON.stringify(result.columns),
      sizeBytes: Math.min(fileSize, 2_147_483_647),
    };
    await prisma.lakehouseTable.upsert({
      where: { layer_tableName: { layer: "BRONZE", tableName: finalTable } },
      update: entry,
      create: {
        ...entry,
        layer: "BRONZE",
        tableName: finalTable,
        displayName:
          options.displayName ?? finalTable.replace(/^(?:t_)?bronze_(?:db|gs)_/, "").replace(/_/g, " "),
        ...(options.description ? { description: options.description } : {}),
        ...(tenantId ? { tenantId } : {}),
      },
    });

    let quality: QualityReport | undefined;
    try {
      quality = await profileLakehouseTable("bronze", finalTable, tenantId);
    } catch (profErr) {
      console.warn("[BRONZE-INGEST] Auto-profiling skipped:", profErr);
    }
    return {
      success: true,
      tableName: finalTable,
      rows: result.rows,
      totalRows: result.total,
      rejectedRows: result.rejected,
      columns: result.columns,
      quality,
    };
  } catch (err) {
    return failed(err instanceof Error ? err.message : String(err));
  }
}
