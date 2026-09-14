import path from "path";
import { spawn } from "child_process";

export function ingestToBronze(
  filePath: string,
  sourceId: number,
  fileSize: number,
  tableName: string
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
