import { writeFileSync } from "fs";
import { unlink } from "fs/promises";
import os from "os";
import path from "path";
import { sendPipelineAlert } from "@/lib/alerting";
import { invalidateDashboardCache } from "@/lib/cache";
import { prisma } from "@/lib/prisma";
import { jobQueue } from "@/lib/queue";
import { broadcastStreamEvent } from "@/lib/stream-bus";
import { findForbiddenTable } from "@/lib/table-access";
import { tablePublished } from "@/lib/table-published";

/** Runs pipelines for both the "Jalankan" button and the scheduler. */

interface EtlParsedResult {
  success: boolean;
  rows: number;
  columns: { name: string; type: string }[];
  outputs?: {
    layer: string;
    table: string;
    rows: number;
    columns: { name: string; type: string }[];
    quality?: { score: number; details: any };
  }[];
  logs: string;
  error: string | null;
}

function parseEtlOutput(code: number | null, stdout: string, stderr: string): EtlParsedResult {
  const logs = stdout + (stderr ? "\n=== STDERR ===\n" + stderr : "");
  try {
    const lines = stdout.split("\n");
    const jsonLine = lines.filter((l) => l.trim().startsWith("{")).pop() || "{}";
    const result = JSON.parse(jsonLine);
    return {
      success: code === 0,
      rows: result.rows || 0,
      columns: result.columns || [],
      outputs: result.outputs || [],
      logs,
      error: code === 0 ? null : stderr || result.error || "ETL worker exited with error",
    };
  } catch {
    return {
      success: code === 0,
      rows: 0,
      columns: [],
      outputs: [],
      logs,
      error: code === 0 ? null : stderr || "ETL worker exited with error",
    };
  }
}

async function assertTenantTableOwnership(
  layer: string,
  tableName: string,
  tenantId?: number | null
): Promise<void> {
  if (!tenantId) return;
  const existing = await prisma.lakehouseTable.findUnique({
    where: {
      layer_tableName: {
        layer: layer.toUpperCase(),
        tableName,
      },
    },
    select: { tenantId: true },
  });
  if (existing && existing.tenantId && existing.tenantId !== tenantId) {
    throw new Error(
      `Isolasi Multi-Tenant: tabel "${layer.toLowerCase()}.${tableName}" sudah dimiliki oleh tenant lain.`
    );
  }
}

async function finalizePipelineRun(
  pipeline: any,
  runId: number,
  sourceInfo: any,
  tenantId: number | null | undefined,
  result: EtlParsedResult
) {
  let finalSuccess = result.success;
  let finalError = result.error;

  // Register lakehouse tables and lineage with multi-tenant collision guard
  if (finalSuccess && result.outputs && result.outputs.length > 0) {
    try {
      for (const output of result.outputs) {
        const layerUpper = output.layer.toUpperCase();
        await assertTenantTableOwnership(layerUpper, output.table, tenantId);

        const columnsJson = JSON.stringify(output.columns || []);
        const qScore = output.quality?.score ?? 100.0;
        const qDetails = output.quality?.details ? JSON.stringify(output.quality.details) : null;

        await prisma.lakehouseTable.upsert({
          where: {
            layer_tableName: {
              layer: layerUpper,
              tableName: output.table,
            },
          },
          update: {
            rowsCount: output.rows,
            schema: columnsJson,
            pipelineId: pipeline.id,
            qualityScore: qScore,
            qualityDetails: qDetails,
            updatedAt: new Date(),
          },
          create: {
            layer: layerUpper,
            tableName: output.table,
            displayName: output.table
              .replace(/_/g, " ")
              .replace(/\b\w/g, (c: string) => c.toUpperCase()),
            schema: columnsJson,
            rowsCount: output.rows,
            pipelineId: pipeline.id,
            qualityScore: qScore,
            qualityDetails: qDetails,
            ...(tenantId ? { tenantId } : {}),
          },
        });

        try {
          const srcLayer = pipeline.source
            ? "BRONZE"
            : (sourceInfo.sourceLayer || "BRONZE").toUpperCase();
          const srcTable = pipeline.source
            ? pipeline.source.name || pipeline.source.fileName || `source_${pipeline.source.id}`
            : sourceInfo.sourceTable || "source_table";

          await prisma.dataLineage.create({
            data: {
              sourceLayer: srcLayer,
              sourceTable: srcTable,
              targetLayer: layerUpper,
              targetTable: output.table,
              pipelineId: pipeline.id,
              transform: JSON.stringify({
                stepsCount: pipeline.steps.length,
                rowsProcessed: output.rows,
              }),
            },
          });
        } catch {
          // Non-blocking if lineage record already exists
        }
      }
    } catch (tenantErr: any) {
      finalSuccess = false;
      finalError = tenantErr.message;
    }
  } else if (finalSuccess && result.rows > 0) {
    const outputStep = pipeline.steps.find(
      (s: any) => s.type === "OUTPUT" && s.outputLayer && s.outputTable
    );
    if (outputStep?.outputLayer && outputStep?.outputTable) {
      try {
        await assertTenantTableOwnership(
          outputStep.outputLayer,
          outputStep.outputTable,
          tenantId
        );
        const columnsJson = JSON.stringify(result.columns || []);
        await prisma.lakehouseTable.upsert({
          where: {
            layer_tableName: {
              layer: outputStep.outputLayer,
              tableName: outputStep.outputTable,
            },
          },
          update: { rowsCount: result.rows, schema: columnsJson, updatedAt: new Date() },
          create: {
            layer: outputStep.outputLayer,
            tableName: outputStep.outputTable,
            displayName: outputStep.outputTable
              .replace(/_/g, " ")
              .replace(/\b\w/g, (c: string) => c.toUpperCase()),
            schema: columnsJson,
            rowsCount: result.rows,
            ...(tenantId ? { tenantId } : {}),
          },
        });
      } catch (tenantErr: any) {
        finalSuccess = false;
        finalError = tenantErr.message;
      }
    }
  }

  const finishedRun = await prisma.pipelineRun.update({
    where: { id: runId },
    data: {
      status: finalSuccess ? "SUCCESS" : "FAILED",
      finishedAt: new Date(),
      rowsOutput: finalSuccess ? result.rows : 0,
      errorMessage: finalSuccess ? null : finalError || null,
      logs: result.logs || "",
    },
  });

  if (finalSuccess) {
    await prisma.pipeline.update({
      where: { id: pipeline.id },
      data: { status: "ACTIVE" },
    });

    // Invalidate Redis analytical caches asynchronously when pipeline updates Lakehouse data
    if (process.env.REDIS_URL) {
      invalidateDashboardCache().catch(() => {});
    }
    for (const out of result.outputs ?? []) await tablePublished(out.layer, out.table, tenantId);
  }

  const durationSec = finishedRun.startedAt
    ? Math.round((new Date().getTime() - new Date(finishedRun.startedAt).getTime()) / 1000)
    : 0;

  // Broadcast live telemetry & alert over WebSocket/SSE
  broadcastStreamEvent("telemetry", {
    event: finalSuccess ? "PIPELINE_COMPLETED" : "PIPELINE_FAILED",
    tenantId: pipeline.tenantId ?? undefined,
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    runId,
    status: finishedRun.status,
    rowsOutput: finishedRun.rowsOutput,
    durationSeconds: durationSec,
    timestamp: new Date().toISOString(),
  });

  if (!finalSuccess) {
    broadcastStreamEvent("alerts", {
      level: "ERROR",
      tenantId: pipeline.tenantId ?? undefined,
      title: `Pipeline gagal: ${pipeline.name}`,
      message: finalError || "Eksekusi pipeline gagal",
      pipelineId: pipeline.id,
      runId,
      timestamp: new Date().toISOString(),
    });
  }

  sendPipelineAlert({
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    runId,
    status: finalSuccess ? "SUCCESS" : "FAILED",
    rowsOutput: result.rows,
    durationSeconds: durationSec,
    errorMessage: finalSuccess ? undefined : finalError || undefined,
  }).catch(() => {});

  return finishedRun;
}

const parseConfig = (raw: unknown): Record<string, any> => {
  if (typeof raw !== "string") return (raw as Record<string, any>) || {};
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};

const withSteps = { steps: { orderBy: { order: "asc" as const } }, source: true };

/** Loads a pipeline together with everything a run needs. */
export function findRunnablePipeline(where: { id: number; userId?: number; tenantId?: number }) {
  return prisma.pipeline.findFirst({ where, include: withSteps });
}
type RunnablePipeline = NonNullable<Awaited<ReturnType<typeof findRunnablePipeline>>>;

export class PipelineAccessError extends Error {}

function describeSource(pipeline: RunnablePipeline): Record<string, unknown> {
  const { source } = pipeline;
  if (!source) {
    const cfg = parseConfig(pipeline.steps.find((s) => s.type === "SOURCE")?.config);
    return {
      sourceTable: cfg.sourceTable || cfg.sourceId || "unknown",
      sourceLayer: cfg.sourceLayer || "BRONZE",
      fromLakehouse: true,
    };
  }
  const cfg = parseConfig(source.config);
  if (cfg.syncMode === "incremental" && cfg.bronzeTable) {
    // The downloaded file holds only the latest changes; Bronze holds the whole table.
    return {
      sourceTable: cfg.bronzeTable,
      sourceLayer: "BRONZE",
      fromLakehouse: true,
      withoutBookkeeping: true,
      latestBy: cfg.primaryKeyColumns ?? [],
    };
  }
  return {
    filePath: source.filePath,
    fileSize: source.fileSize,
    fileName: source.fileName,
    ...(cfg.sheetName ? { sheetName: cfg.sheetName } : {}),
  };
}

/**
 * Creates a run record and queues the run. `finished` resolves with the final record and
 * never rejects: a crash is stored on the record as a failed run.
 */
export async function startPipelineRun(pipeline: RunnablePipeline, tenantId?: number | null) {
  let lakehouseSource: { layer: string; table: string } | null = null;
  const sourceInfo: any = describeSource(pipeline);
  if (!pipeline.source && pipeline.steps.some((s) => s.type === "SOURCE")) {
    lakehouseSource = { layer: sourceInfo.sourceLayer, table: String(sourceInfo.sourceTable) };
  }
  const forbidden =
    pipeline.source && pipeline.source.tenantId && pipeline.source.tenantId !== tenantId
      ? "data source"
      : await findForbiddenTable(pipeline.steps, lakehouseSource, tenantId);
  if (forbidden) throw new PipelineAccessError(`Akses ditolak ke ${forbidden}`);

  const run = await prisma.pipelineRun.create({
    data: { pipelineId: pipeline.id, status: "PENDING" },
  });
  const configPath = path.join(os.tmpdir(), `gaung_pipeline_${run.id}.json`);

  const execute = async () => {
    try {
      writeFileSync(
        configPath,
        JSON.stringify({
          pipelineId: pipeline.id,
          runId: run.id,
          source: sourceInfo,
          steps: pipeline.steps.map((s) => ({ ...s, config: parseConfig(s.config) })),
        })
      );
      const { code, stdout, stderr } = await jobQueue.enqueueAndWait({
        id: `pipeline_${run.id}`,
        type: "pipeline",
        runId: run.id,
        scriptPath: path.join(process.cwd(), "worker", "etl_runner.py"),
        args: [configPath],
        onStart: async () => {
          await prisma.pipelineRun.update({
            where: { id: run.id },
            data: { status: "RUNNING", startedAt: new Date() },
          });
          broadcastStreamEvent("telemetry", {
            tenantId: pipeline.tenantId ?? undefined,
            event: "PIPELINE_STARTED",
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
            runId: run.id,
            status: "RUNNING",
            timestamp: new Date().toISOString(),
          });
        },
      });
      return await finalizePipelineRun(pipeline, run.id, sourceInfo, tenantId, parseEtlOutput(code, stdout, stderr));
    } catch (error: any) {
      sendPipelineAlert({
        pipelineId: pipeline.id,
        pipelineName: pipeline.name,
        runId: run.id,
        status: "FAILED",
        errorMessage: error.message,
      }).catch(() => {});
      return prisma.pipelineRun.update({
        where: { id: run.id },
        data: { status: "FAILED", finishedAt: new Date(), errorMessage: error.message },
      });
    } finally {
      await unlink(configPath).catch(() => {});
    }
  };
  return { run, finished: execute() };
}
