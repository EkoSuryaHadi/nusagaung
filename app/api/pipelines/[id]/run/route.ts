import { NextRequest, NextResponse } from "next/server";
import { getSession, type SessionData } from "@/lib/auth";
import { findForbiddenTable } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { jobQueue } from "@/lib/queue";
import { broadcastStreamEvent } from "@/lib/stream-bus";
import { sendPipelineAlert } from "@/lib/alerting";
import { invalidateDashboardCache, invalidateLakehouseCache } from "@/lib/cache";
import { writeFileSync } from "fs";
import path from "path";
import os from "os";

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
  tenantId?: number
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
  session: SessionData,
  result: EtlParsedResult
) {
  let finalSuccess = result.success;
  let finalError = result.error;

  // Register lakehouse tables and lineage with multi-tenant collision guard
  if (finalSuccess && result.outputs && result.outputs.length > 0) {
    try {
      for (const output of result.outputs) {
        const layerUpper = output.layer.toUpperCase();
        await assertTenantTableOwnership(layerUpper, output.table, session.tenantId);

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
            ...(session.tenantId ? { tenantId: session.tenantId } : {}),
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
          session.tenantId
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
            ...(session.tenantId ? { tenantId: session.tenantId } : {}),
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
      if (result.outputs && result.outputs.length > 0) {
        for (const out of result.outputs) {
          invalidateLakehouseCache(out.layer.toLowerCase(), out.table).catch(() => {});
        }
      }
    }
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

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const pipelineId = parseInt(id, 10);
  if (isNaN(pipelineId)) {
    return NextResponse.json({ error: "Invalid pipeline ID" }, { status: 400 });
  }

  const pipeline = await prisma.pipeline.findFirst({
    where: {
      id: pipelineId,
      userId: session.userId,
      ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    },
    include: { steps: { orderBy: { order: "asc" } }, source: true },
  });

  if (!pipeline) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Detect optional async mode (Prefer: respond-async header or { async: true } body)
  let asyncMode = req.headers.get("prefer")?.includes("respond-async") || false;
  if (!asyncMode) {
    try {
      const body = await req.json();
      if (body && body.async === true) asyncMode = true;
    } catch {
      // Empty or non-JSON body is valid for default sync-queued execution
    }
  }

  const sourceStep = pipeline.steps.find((s: any) => s.type === "SOURCE");
  let lakehouseSource: { layer: string; table: string } | null = null;
  if (!pipeline.source && sourceStep) {
    const cfg = typeof sourceStep.config === "string" ? JSON.parse(sourceStep.config) : (sourceStep.config as any);
    lakehouseSource = {
      layer: cfg?.sourceLayer || "BRONZE",
      table: String(cfg?.sourceTable || cfg?.sourceId || "unknown"),
    };
  }
  const forbidden =
    pipeline.source && pipeline.source.tenantId && pipeline.source.tenantId !== session.tenantId
      ? "data source"
      : await findForbiddenTable(pipeline.steps, lakehouseSource, session.tenantId);
  if (forbidden) {
    return NextResponse.json({ error: `Akses ditolak ke ${forbidden}` }, { status: 403 });
  }

  // Create run record in PENDING state
  const run = await prisma.pipelineRun.create({
    data: { pipelineId: pipeline.id, status: "PENDING" },
  });

  try {
    // Build source info — from DataSource or lakehouse table
    const sourceInfo: any = {};
    if (pipeline.source) {
      sourceInfo.filePath = pipeline.source.filePath;
      sourceInfo.fileSize = pipeline.source.fileSize;
      sourceInfo.fileName = pipeline.source.fileName;
      try {
        const parsedCfg =
          typeof pipeline.source.config === "string"
            ? JSON.parse(pipeline.source.config || "{}")
            : pipeline.source.config || {};
        if (parsedCfg?.sheetName) {
          sourceInfo.sheetName = parsedCfg.sheetName;
        }
      } catch {
        // ignore malformed source config JSON
      }
    } else {
      const sourceStep = pipeline.steps.find((s: any) => s.type === "SOURCE");
      const sourceConfig = sourceStep
        ? typeof sourceStep.config === "string"
          ? JSON.parse(sourceStep.config)
          : sourceStep.config
        : {};
      sourceInfo.sourceTable = sourceConfig.sourceTable || sourceConfig.sourceId || "unknown";
      sourceInfo.sourceLayer = sourceConfig.sourceLayer || "BRONZE";
      sourceInfo.fromLakehouse = true;
    }

    // Write pipeline config for Python worker
    const configPath = path.join(os.tmpdir(), `gaung_pipeline_${run.id}.json`);
    writeFileSync(
      configPath,
      JSON.stringify({
        pipelineId: pipeline.id,
        runId: run.id,
        source: sourceInfo,
        steps: pipeline.steps.map((s: any) => ({
          ...s,
          config: typeof s.config === "string" ? JSON.parse(s.config) : s.config,
        })),
      })
    );

    const scriptPath = path.join(process.cwd(), "worker", "etl_runner.py");
    const onStart = async () => {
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
    };

    if (asyncMode) {
      jobQueue.enqueue({
        id: `pipeline_${run.id}`,
        type: "pipeline",
        runId: run.id,
        scriptPath,
        args: [configPath],
        onStart,
        onComplete: async (code, stdout, stderr) => {
          const parsed = parseEtlOutput(code, stdout, stderr);
          await finalizePipelineRun(pipeline, run.id, sourceInfo, session, parsed);
        },
        onError: async (err) => {
          await finalizePipelineRun(pipeline, run.id, sourceInfo, session, {
            success: false,
            rows: 0,
            columns: [],
            logs: "",
            error: err.message,
          });
        },
      });

      return NextResponse.json(
        {
          id: run.id,
          runId: run.id,
          pipelineId: pipeline.id,
          status: "PENDING",
          queue: jobQueue.getQueueStats(),
        },
        { status: 202 }
      );
    }

    // Default backward-compatible mode: still goes through JobQueue concurrency guard!
    const { code, stdout, stderr } = await jobQueue.enqueueAndWait({
      id: `pipeline_${run.id}`,
      type: "pipeline",
      runId: run.id,
      scriptPath,
      args: [configPath],
      onStart,
    });

    const parsed = parseEtlOutput(code, stdout, stderr);
    const finishedRun = await finalizePipelineRun(pipeline, run.id, sourceInfo, session, parsed);
    return NextResponse.json(finishedRun);
  } catch (error: any) {
    await prisma.pipelineRun.update({
      where: { id: run.id },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errorMessage: error.message,
      },
    });

    sendPipelineAlert({
      pipelineId: pipeline.id,
      pipelineName: pipeline.name,
      runId: run.id,
      status: "FAILED",
      errorMessage: error.message,
    }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
