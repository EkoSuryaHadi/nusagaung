import path from "path";
import { spawn } from "child_process";
import { prisma } from "@/lib/prisma";
import { profileLakehouseTable, type QualityReport } from "@/lib/data-quality";

export function ingestToBronze(
  filePath: string,
  sourceId: number,
  fileSize: number,
  tableName: string,
  tenantId?: number | null
): Promise<{
  success: boolean;
  tableName: string;
  rows: number;
  columns: { name: string; type: string }[];
  quality?: QualityReport;
  error?: string;
}> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "worker", "etl_runner.py");
    const pythonCmd = process.env.PYTHON_PATH || (process.platform === "win32" ? "python" : "python3");

    const proc = spawn(
      pythonCmd,
      [
        scriptPath,
        "--ingest-bronze",
        filePath,
        String(sourceId),
        String(fileSize),
        tableName,
      ],
      {
        env: { ...process.env },
        timeout: 300000,
      }
    );

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data: Buffer) => {
      stdout += data.toString();
    });
    proc.stderr.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    proc.on("close", async (code: number | null) => {
      try {
        const lines = stdout.split("\n");
        const jsonLine = lines.filter((l) => l.trim().startsWith("{")).pop() || "{}";
        const result = JSON.parse(jsonLine);
        if (result.success) {
          const finalTable = result.tableName || tableName;
          // The catalog entry carries the tenant; without it the table is invisible to its owner.
          const entry = {
            rowsCount: result.rows || 0,
            schema: JSON.stringify(result.columns || []),
            sizeBytes: fileSize,
          };
          await prisma.lakehouseTable.upsert({
            where: { layer_tableName: { layer: "BRONZE", tableName: finalTable } },
            update: entry,
            create: {
              ...entry,
              layer: "BRONZE",
              tableName: finalTable,
              displayName: finalTable.replace(/^(?:t_)?bronze_(?:db|gs)_/, "").replace(/_/g, " "),
              ...(tenantId ? { tenantId } : {}),
            },
          });
          let quality: QualityReport | undefined;
          try {
            quality = await profileLakehouseTable("bronze", finalTable, tenantId);
          } catch (profErr) {
            console.warn("[BRONZE-INGEST] Auto-profiling skipped:", profErr);
          }
          resolve({
            success: true,
            tableName: finalTable,
            rows: result.rows || 0,
            columns: result.columns || [],
            quality,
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
