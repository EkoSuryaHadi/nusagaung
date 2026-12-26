import { prisma } from "@/lib/prisma";
import { canWriteTable } from "@/lib/table-access";
import { validateIdentifier } from "@/lib/queryGuard";
import {
  computeQualityReportFromRows,
  isCorruptedNumericToken,
  isNullOrEmpty,
  normalizeRows,
  parseNumericValue,
  parseTimestampMs,
  profileLakehouseTable,
  resolveRowRules,
  resolveSensorRange,
  type QualityReport,
  type SchemaColumn,
} from "@/lib/data-quality";

export type PromoteMode = "clean_and_split" | "strict";

export interface PromoteOptions {
  targetTable?: string;
  mode?: PromoteMode;
  minScore?: number;
  deduplicate?: boolean;
  dropNullKeys?: boolean;
  filterOutliers?: boolean;
  filterInvalidTimestamps?: boolean;
  dryRun?: boolean;
  tenantId?: number | null;
}

export interface QuarantinedRow {
  row: Record<string, unknown>;
  reason: string;
}

export interface SplitResult {
  cleanRows: Record<string, unknown>[];
  quarantinedRows: QuarantinedRow[];
  reasonCounts: Record<string, number>;
}

export interface PromoteResult {
  success: boolean;
  dryRun: boolean;
  promoted: boolean;
  blockedReason?: string;
  sourceTable: string;
  targetTable: string;
  mode: PromoteMode;
  totalRows: number;
  cleanRowsCount: number;
  quarantinedRowsCount: number;
  reasonCounts: Record<string, number>;
  /** Text columns recognised as dates or numbers and stored with that type */
  dateColumns?: string[];
  numberColumns?: string[];
  sampleQuarantine: Array<{ reason: string; row: Record<string, unknown> }>;
  qualityBefore: QualityReport;
  qualityAfter?: QualityReport;
}

const MAX_PROMOTE_ROWS = 100_000;

export function deriveSilverTableName(bronzeTable: string): string {
  const stripped = bronzeTable
    .replace(/^bronze_db_/i, "")
    .replace(/^bronze_/i, "")
    .replace(/^raw_/i, "");
  const clean = stripped.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+|_+$/g, "");
  const base = clean || bronzeTable.replace(/[^a-zA-Z0-9_]/g, "_");
  const prefixed = `silver_${base}`;
  return /^[0-9]/.test(prefixed) ? `t_${prefixed}` : prefixed;
}

/**
 * Pure deterministic row splitter for Bronze -> Silver Quality Gate.
 * Separates valid rows (destined for Silver) from dirty/glitch/duplicate rows (destined for Quarantine).
 */
export function splitCleanAndDirtyRows(
  rawColumns: SchemaColumn[],
  rawRows: Record<string, unknown>[],
  opts: {
    deduplicate?: boolean;
    dropNullKeys?: boolean;
    filterOutliers?: boolean;
    filterInvalidTimestamps?: boolean;
    nowMs?: number;
  } = {}
): SplitResult {
  const deduplicate = opts.deduplicate ?? true;
  const dropNullKeys = opts.dropNullKeys ?? true;
  const filterOutliers = opts.filterOutliers ?? true;
  const filterInvalidTimestamps = opts.filterInvalidTimestamps ?? true;
  const nowMs = opts.nowMs ?? Date.now();

  const { columns, rows } = normalizeRows(rawColumns, rawRows);
  const rules = resolveRowRules(columns, nowMs);
  const { deviceCol, timestampCol, telemetry, minValidMs, maxValidMs } = rules;
  const numericCols = columns
    .filter(rules.isNumeric)
    .map((col) => ({ ...col, range: telemetry ? resolveSensorRange(col.name, rows) : null }));

  const seenKeys = new Set<string>();
  const cleanRows: Record<string, unknown>[] = [];
  const quarantinedRows: QuarantinedRow[] = [];
  const reasonCounts: Record<string, number> = {};

  const recordReason = (code: string) => {
    reasonCounts[code] = (reasonCounts[code] || 0) + 1;
  };

  for (const [index, row] of rows.entries()) {
    const reasons: string[] = [];

    // 1. Key column null check
    if (dropNullKeys && telemetry) {
      if (deviceCol && isNullOrEmpty(row[deviceCol])) {
        reasons.push(`NULL_KEY:${deviceCol}`);
        recordReason(`NULL_KEY:${deviceCol}`);
      }
      if (timestampCol && isNullOrEmpty(row[timestampCol])) {
        reasons.push(`NULL_KEY:${timestampCol}`);
        recordReason(`NULL_KEY:${timestampCol}`);
      }
    }

    // 2. Timestamp sanity check
    if (filterInvalidTimestamps && rules.checkTimestamp && timestampCol && !isNullOrEmpty(row[timestampCol])) {
      const tsMs = parseTimestampMs(row[timestampCol]);
      if (tsMs === null || tsMs < minValidMs || tsMs > maxValidMs) {
        reasons.push(`INVALID_TIMESTAMP:${timestampCol}`);
        recordReason(`INVALID_TIMESTAMP:${timestampCol}`);
      }
    }

    // 3. Numeric corruption & sensor range check
    if (filterOutliers) {
      for (const col of numericCols) {
        const val = row[col.name];
        if (isNullOrEmpty(val)) continue;
        if (isCorruptedNumericToken(val)) {
          reasons.push(`TYPE_CORRUPTION:${col.name}`);
          recordReason(`TYPE_CORRUPTION:${col.name}`);
          continue;
        }
        const rangeRule = col.range;
        if (rangeRule) {
          const num = parseNumericValue(val);
          if (num !== null && (num < rangeRule.min || num > rangeRule.max)) {
            reasons.push(`OUT_OF_RANGE:${col.name}=${num}`);
            recordReason(`OUT_OF_RANGE:${col.name}`);
          }
        }
      }
    }

    // 4. Deduplication check
    if (deduplicate && reasons.length === 0) {
      const key =
        telemetry && deviceCol && timestampCol
          ? `${String(row[deviceCol] ?? "")}::${String(row[timestampCol] ?? "")}`
          : columns.map((c) => String(row[c.name] ?? "")).join("|");
      if (seenKeys.has(key)) {
        reasons.push("DUPLICATE_KEY");
        recordReason("DUPLICATE_KEY");
      } else {
        seenKeys.add(key);
      }
    }

    if (reasons.length > 0) {
      // Keep the original values, so the user can recognise the row in their file.
      quarantinedRows.push({ row: rawRows[index], reason: reasons.join("; ") });
    } else {
      // Trim string values cleanly when promoting to Silver
      const cleaned: Record<string, unknown> = {};
      for (const col of columns) {
        const v = row[col.name];
        cleaned[col.name] = typeof v === "string" ? v.trim() : v;
      }
      cleanRows.push(cleaned);
    }
  }

  return { cleanRows, quarantinedRows, reasonCounts };
}

function mapPgColumnType(dataType: string): string {
  const lower = dataType.toLowerCase();
  if (lower.includes("bigint")) return "BIGINT";
  if (lower.includes("int")) return "INTEGER";
  if (lower.includes("double") || lower.includes("real") || lower.includes("float")) {
    return "DOUBLE PRECISION";
  }
  if (lower.includes("numeric") || lower.includes("decimal")) return "NUMERIC";
  if (lower.includes("bool")) return "BOOLEAN";
  if (lower === "timestamp without time zone") return "TIMESTAMP";
  if (lower.includes("timestamp")) return "TIMESTAMPTZ";
  if (lower === "date") return "DATE";
  return "TEXT";
}

/**
 * Promote a Bronze table to Silver with Quality Gate & Row-Level Quarantine Split.
 */
export async function promoteBronzeToSilver(
  rawBronzeTable: string,
  options: PromoteOptions = {}
): Promise<PromoteResult> {
  const sourceTable = validateIdentifier(rawBronzeTable, "Bronze table name");
  const targetTable = validateIdentifier(
    options.targetTable || deriveSilverTableName(sourceTable),
    "Silver table name"
  );
  const mode: PromoteMode = options.mode === "strict" ? "strict" : "clean_and_split";
  const minScore = options.minScore ?? 95;
  const dryRun = options.dryRun ?? false;

  if (!(await canWriteTable("SILVER", targetTable, options.tenantId))) {
    throw new TypeError(`Tabel silver.${targetTable} sudah dipakai tenant lain`);
  }

  // 1. Inspect Bronze schema from PostgreSQL
  const colRows = (await prisma.$queryRawUnsafe(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'bronze' AND table_name = $1
     ORDER BY ordinal_position`,
    sourceTable
  )) as Array<{ column_name: string; data_type: string }>;

  if (colRows.length === 0) {
    throw new Error(`Tabel bronze.${sourceTable} tidak ditemukan di database.`);
  }

  const rawColumns: SchemaColumn[] = colRows.map((c) => ({
    name: c.column_name,
    type: c.data_type,
  }));

  // 2. Load rows (capped safely at 100k rows for Node-side quality split)
  const rawRows = (await prisma.$queryRawUnsafe(
    `SELECT * FROM "bronze"."${sourceTable}" LIMIT ${MAX_PROMOTE_ROWS}`
  )) as Record<string, unknown>[];
  const { columns, rows, kinds } = normalizeRows(rawColumns, rawRows);
  const columnsOfKind = (kind: string) => Object.keys(kinds).filter((name) => kinds[name] === kind);

  const qualityBefore = computeQualityReportFromRows(rawColumns, rawRows, rawRows.length);

  // Strict mode gate check
  if (mode === "strict" && qualityBefore.score < minScore) {
    return {
      success: true,
      dryRun,
      promoted: false,
      blockedReason: `Skor kualitas Bronze (${qualityBefore.score}%) di bawah ambang batas mode Strict (${minScore}%). Gunakan mode Clean & Split untuk memisahkan baris kotor ke Quarantine.`,
      sourceTable,
      targetTable,
      mode,
      totalRows: rows.length,
      cleanRowsCount: qualityBefore.cleanRowsEstimate,
      quarantinedRowsCount: qualityBefore.dirtyRowsEstimate,
      reasonCounts: {},
      sampleQuarantine: [],
      qualityBefore,
    };
  }

  // 3. Split clean vs quarantined rows
  const split = splitCleanAndDirtyRows(rawColumns, rawRows, {
    deduplicate: options.deduplicate ?? true,
    dropNullKeys: options.dropNullKeys ?? true,
    filterOutliers: options.filterOutliers ?? true,
    filterInvalidTimestamps: options.filterInvalidTimestamps ?? true,
  });

  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      promoted: false,
      sourceTable,
      targetTable,
      mode,
      totalRows: rows.length,
      cleanRowsCount: split.cleanRows.length,
      quarantinedRowsCount: split.quarantinedRows.length,
      reasonCounts: split.reasonCounts,
      sampleQuarantine: split.quarantinedRows.slice(0, 5),
      qualityBefore,
    };
  }

  // 4. Write clean rows to silver.<targetTable>
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "silver"`);
  await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "silver"."${targetTable}"`);

  const colDefs = columns
    .map((c) => `"${validateIdentifier(c.name, "Column")}" ${mapPgColumnType(c.type)}`)
    .join(", ");
  await prisma.$executeRawUnsafe(`CREATE TABLE "silver"."${targetTable}" (${colDefs})`);

  const colNamesSql = columns.map((c) => `"${c.name}"`).join(", ");
  const batchSize = 300;
  for (let start = 0; start < split.cleanRows.length; start += batchSize) {
    const batch = split.cleanRows.slice(start, start + batchSize);
    const params: unknown[] = [];
    const valueTuples: string[] = [];
    let pIdx = 1;
    for (const r of batch) {
      const placeholders: string[] = [];
      for (const c of columns) {
        const val = r[c.name];
        params.push(val === undefined ? null : val);
        // Dates travel as text; PostgreSQL does not turn text parameters into timestamps by itself.
        placeholders.push(kinds[c.name] === "date" ? `CAST($${pIdx++} AS TIMESTAMP)` : `$${pIdx++}`);
      }
      valueTuples.push(`(${placeholders.join(", ")})`);
    }
    await prisma.$executeRawUnsafe(
      `INSERT INTO "silver"."${targetTable}" (${colNamesSql}) VALUES ${valueTuples.join(", ")}`,
      ...params
    );
  }

  // 5. Write quarantined rows to silver._quarantine_rows (DLQ)
  if (split.quarantinedRows.length > 0) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS silver._quarantine_rows (
        id SERIAL PRIMARY KEY,
        pipeline_id INTEGER,
        source_table TEXT,
        quarantine_reason TEXT,
        raw_payload JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    const qBatchSize = 200;
    for (let start = 0; start < split.quarantinedRows.length; start += qBatchSize) {
      const batch = split.quarantinedRows.slice(start, start + qBatchSize);
      const params: unknown[] = [];
      const tuples: string[] = [];
      let pIdx = 1;
      for (const item of batch) {
        params.push(sourceTable, item.reason, JSON.stringify(item.row));
        tuples.push(`(NULL, $${pIdx++}, $${pIdx++}, $${pIdx++}::jsonb)`);
      }
      await prisma.$executeRawUnsafe(
        `INSERT INTO silver._quarantine_rows (pipeline_id, source_table, quarantine_reason, raw_payload) VALUES ${tuples.join(", ")}`,
        ...params
      );
    }
  }

  // 6. Upsert LakehouseTable metadata for SILVER
  const schemaJson = JSON.stringify(
    columns.map((c) => ({ name: c.name, type: mapPgColumnType(c.type) }))
  );
  const approxSizeBytes = Buffer.byteLength(
    JSON.stringify(split.cleanRows.slice(0, 50)),
    "utf8"
  ) * Math.max(1, Math.ceil(split.cleanRows.length / 50));

  await prisma.lakehouseTable.upsert({
    where: {
      layer_tableName: {
        layer: "SILVER",
        tableName: targetTable,
      },
    },
    update: {
      rowsCount: split.cleanRows.length,
      sizeBytes: approxSizeBytes,
      schema: schemaJson,
      description: `Promoted from bronze.${sourceTable} (${split.cleanRows.length} clean, ${split.quarantinedRows.length} quarantined)`,
      updatedAt: new Date(),
    },
    create: {
      layer: "SILVER",
      tableName: targetTable,
      displayName: targetTable.replace(/^silver_/i, "").replace(/_/g, " "),
      description: `Promoted from bronze.${sourceTable} (${split.cleanRows.length} clean, ${split.quarantinedRows.length} quarantined)`,
      schema: schemaJson,
      rowsCount: split.cleanRows.length,
      sizeBytes: approxSizeBytes,
      ...(options.tenantId ? { tenantId: options.tenantId } : {}),
    },
  });

  // 7. Re-profile Silver table so its verified score is persisted
  const qualityAfter = await profileLakehouseTable("silver", targetTable, options.tenantId);

  // 8. Record Bronze -> Silver lineage
  try {
    await prisma.dataLineage.upsert({
      where: {
        sourceLayer_sourceTable_targetLayer_targetTable: {
          sourceLayer: "BRONZE",
          sourceTable,
          targetLayer: "SILVER",
          targetTable,
        },
      },
      update: {
        transform: JSON.stringify({
          type: "QUALITY_GATE_PROMOTE",
          mode,
          cleanRows: split.cleanRows.length,
          quarantinedRows: split.quarantinedRows.length,
          reasonCounts: split.reasonCounts,
          promotedAt: new Date().toISOString(),
        }),
      },
      create: {
        sourceLayer: "BRONZE",
        sourceTable,
        targetLayer: "SILVER",
        targetTable,
        transform: JSON.stringify({
          type: "QUALITY_GATE_PROMOTE",
          mode,
          cleanRows: split.cleanRows.length,
          quarantinedRows: split.quarantinedRows.length,
          reasonCounts: split.reasonCounts,
          promotedAt: new Date().toISOString(),
        }),
      },
    });
  } catch (linErr) {
    console.warn("[SILVER-PROMOTER] Lineage upsert skipped:", linErr);
  }

  // 9. Send quarantine alert notification when bad rows are isolated
  if (split.quarantinedRows.length > 0) {
    try {
      const { sendPipelineAlert } = await import("@/lib/alerting");
      const reasonSummary = Object.entries(split.reasonCounts)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      await sendPipelineAlert({
        pipelineId: 0,
        pipelineName: `Quality Gate: bronze.${sourceTable} → silver.${targetTable}`,
        runId: Date.now() % 1_000_000,
        status: "WARNING",
        rowsOutput: split.cleanRows.length,
        quarantinedCount: split.quarantinedRows.length,
        errorMessage: reasonSummary ? `Alasan karantina: ${reasonSummary}` : undefined,
      });
    } catch (alertErr) {
      console.warn("[SILVER-PROMOTER] Quarantine alert skipped:", alertErr);
    }
  }

  return {
    success: true,
    dryRun: false,
    promoted: true,
    sourceTable,
    targetTable,
    mode,
    totalRows: rows.length,
    cleanRowsCount: split.cleanRows.length,
    quarantinedRowsCount: split.quarantinedRows.length,
    reasonCounts: split.reasonCounts,
    dateColumns: columnsOfKind("date"),
    numberColumns: columnsOfKind("number"),
    sampleQuarantine: split.quarantinedRows.slice(0, 5),
    qualityBefore,
    qualityAfter,
  };
}
