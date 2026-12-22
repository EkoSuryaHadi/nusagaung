import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";

export interface ColumnLineageTrace {
  targetColumn: string;
  dataType: string;
  sourceLayer: string;
  sourceTable: string;
  sourceColumns: string[];
  transformationType: "DIRECT" | "FORMULA" | "SAFE_CAST" | "STRING_OP" | "COALESCE" | "AGGREGATE" | "JOIN";
  expression: string;
  pipelineId?: number;
  pipelineName?: string;
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const layer = searchParams.get("layer");
    const table = searchParams.get("table");

    if (!layer || !table) {
      return NextResponse.json(
        { error: "Parameter 'layer' dan 'table' wajib disertakan" },
        { status: 400 }
      );
    }

    const safeLayer = layer.toUpperCase();
    const safeTable = table.toLowerCase();

    // 1. Fetch target lakehouse table metadata
    const targetTable = await prisma.lakehouseTable.findFirst({
      where: {
        layer: safeLayer,
        tableName: safeTable,
        ...(session.tenantId ? { tenantId: session.tenantId } : {}),
      },
    });

    if (!targetTable) {
      return NextResponse.json(
        { error: `Tabel ${safeLayer}.${safeTable} tidak ditemukan` },
        { status: 404 }
      );
    }

    // Parse target schema columns
    let targetColumns: Array<{ name: string; type: string }> = [];
    try {
      targetColumns = JSON.parse(targetTable.schema || "[]");
    } catch {
      targetColumns = [];
    }

    // 2. Find pipeline that produced this table
    let pipeline = null;
    if (targetTable.pipelineId) {
      pipeline = await prisma.pipeline.findFirst({
        where: { id: targetTable.pipelineId, tenantId: session.tenantId ?? -1 },
        include: { steps: { orderBy: { order: "asc" } }, source: true },
      });
    }

    if (!pipeline) {
      // Find by matching OUTPUT step
      const matchingStep = await prisma.pipelineStep.findFirst({
        where: {
          type: "OUTPUT",
          outputLayer: safeLayer,
          outputTable: safeTable,
          pipeline: { tenantId: session.tenantId ?? -1 },
        },
        include: {
          pipeline: {
            include: { steps: { orderBy: { order: "asc" } }, source: true },
          },
        },
      });
      if (matchingStep) {
        pipeline = matchingStep.pipeline;
      }
    }

    // 3. Trace column-level lineage
    const traces: ColumnLineageTrace[] = [];

    // Determine initial upstream source info
    let sourceLayer = "BRONZE";
    let sourceTable = "raw_source";
    let upstreamColumns: string[] = [];

    if (pipeline) {
      if (pipeline.source) {
        sourceTable = pipeline.source.name || pipeline.source.fileName || `source_${pipeline.source.id}`;
        sourceLayer = "BRONZE";
      } else {
        const srcStep = pipeline.steps.find((s: any) => s.type === "SOURCE");
        if (srcStep) {
          try {
            const cfg = typeof srcStep.config === "string" ? JSON.parse(srcStep.config) : srcStep.config;
            sourceTable = cfg.sourceTable || cfg.sourceId || "source_table";
            sourceLayer = (cfg.sourceLayer || "BRONZE").toUpperCase();
          } catch {
            sourceTable = "source_table";
          }
        }
      }

      // Try to fetch source table columns
      const sourceLakehouse = await prisma.lakehouseTable.findFirst({
        where: {
          layer: sourceLayer,
          tableName: sourceTable.toLowerCase(),
        },
      });
      if (sourceLakehouse) {
        try {
          const parsed = JSON.parse(sourceLakehouse.schema || "[]");
          upstreamColumns = parsed.map((c: any) => c.name);
        } catch {
          upstreamColumns = [];
        }
      }

      // Parse step configs
      const transformStep = pipeline.steps.find((s: any) => s.type === "TRANSFORM");
      const transformCfg = transformStep
        ? (typeof transformStep.config === "string" ? JSON.parse(transformStep.config) : transformStep.config)
        : {};

      const aggregateStep = pipeline.steps.find((s: any) => s.type === "AGGREGATE");
      const aggregateCfg = aggregateStep
        ? (typeof aggregateStep.config === "string" ? JSON.parse(aggregateStep.config) : aggregateStep.config)
        : {};

      const joinStep = pipeline.steps.find((s: any) => s.type === "JOIN");
      const joinCfg = joinStep
        ? (typeof joinStep.config === "string" ? JSON.parse(joinStep.config) : joinStep.config)
        : {};

      const fieldMappings = Array.isArray(transformCfg.fieldMappings) ? transformCfg.fieldMappings : [];
      const stringTransforms = Array.isArray(transformCfg.stringTransforms) ? transformCfg.stringTransforms : [];
      const coalesceRules = Array.isArray(transformCfg.coalesceRules) ? transformCfg.coalesceRules : [];
      const calculatedText = transformCfg.calculatedColumns || "";

      // Parse formula lines
      const formulas: Array<{ targetCol: string; expression: string; referencedCols: string[] }> = [];
      calculatedText.split("\n").forEach((line: string) => {
        const trimmed = line.trim();
        if (trimmed && trimmed.includes("=")) {
          const [left, ...rest] = trimmed.split("=");
          const tCol = left.trim();
          const expr = rest.join("=").trim();
          const tokens = expr.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
          formulas.push({
            targetCol: tCol,
            expression: expr,
            referencedCols: Array.from(new Set(tokens)),
          });
        }
      });

      // Match each target column
      for (const col of targetColumns) {
        const colName = col.name;

        // Formula match
        const formula = formulas.find((f) => f.targetCol === colName);
        if (formula) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: formula.referencedCols,
            transformationType: "FORMULA",
            expression: `${colName} = ${formula.expression}`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // Field mapping / safe cast match
        const mapping = fieldMappings.find((m: any) => (m.targetCol || m.sourceCol) === colName);
        if (mapping) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: [mapping.sourceCol || colName],
            transformationType: "SAFE_CAST",
            expression: `SAFE_CAST(${mapping.sourceCol || colName} AS ${mapping.castType || "TEXT"})`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // String transform match
        const strTrans = stringTransforms.find((s: any) => s.col === colName);
        if (strTrans) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: [colName],
            transformationType: "STRING_OP",
            expression: `${strTrans.op}(${colName})`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // Coalesce match
        const coalesce = coalesceRules.find((c: any) => c.col === colName);
        if (coalesce) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: [colName],
            transformationType: "COALESCE",
            expression: `COALESCE(${colName}, '${coalesce.defaultValue}')`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // Aggregation match
        if (aggregateCfg.aggregations && aggregateCfg.aggregations.includes(colName)) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: [colName],
            transformationType: "AGGREGATE",
            expression: `AGGREGATE(${colName})`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // Join match
        if (joinCfg.joinSource && (joinCfg.leftKeys?.includes(colName) || joinCfg.joinKey === colName)) {
          traces.push({
            targetColumn: colName,
            dataType: col.type,
            sourceLayer,
            sourceTable,
            sourceColumns: [colName],
            transformationType: "JOIN",
            expression: `JOIN KEY ON ${joinCfg.joinSource}`,
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });
          continue;
        }

        // Direct 1-to-1 pass-through
        traces.push({
          targetColumn: colName,
          dataType: col.type,
          sourceLayer,
          sourceTable,
          sourceColumns: [colName],
          transformationType: "DIRECT",
          expression: `Direct Pass-Through (${colName})`,
          pipelineId: pipeline.id,
          pipelineName: pipeline.name,
        });
      }
    } else {
      // Bronze or direct ingestion table
      for (const col of targetColumns) {
        traces.push({
          targetColumn: col.name,
          dataType: col.type,
          sourceLayer: "INGESTION",
          sourceTable: targetTable.displayName || targetTable.tableName,
          sourceColumns: [col.name],
          transformationType: "DIRECT",
          expression: "Raw Ingested Column",
        });
      }
    }

    return NextResponse.json({
      targetTable: {
        id: targetTable.id,
        layer: targetTable.layer,
        tableName: targetTable.tableName,
        displayName: targetTable.displayName,
        rowsCount: targetTable.rowsCount,
        qualityScore: targetTable.qualityScore,
      },
      upstreamSource: {
        layer: sourceLayer,
        table: sourceTable,
      },
      pipeline: pipeline
        ? {
            id: pipeline.id,
            name: pipeline.name,
          }
        : null,
      traces,
      summary: {
        totalColumns: traces.length,
        formulasCount: traces.filter((t) => t.transformationType === "FORMULA").length,
        safeCastsCount: traces.filter((t) => t.transformationType === "SAFE_CAST").length,
        stringOpsCount: traces.filter((t) => t.transformationType === "STRING_OP").length,
        directCount: traces.filter((t) => t.transformationType === "DIRECT").length,
      },
    });
  } catch (error: any) {
    console.error("[Column Lineage API] Error:", error);
    return NextResponse.json(
      { error: error.message || "Gagal mengambil data lineage kolom" },
      { status: 500 }
    );
  }
}
