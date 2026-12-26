import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { tablePublished } from "@/lib/table-published";
import { canWriteTable } from "@/lib/table-access";
import { validateColumnIdentifier, validateIdentifier } from "@/lib/queryGuard";
import { inTransaction, insertRows, quoteIdent, readInBatches } from "@/lib/pg";
import type { ColumnKind } from "@/lib/column-normalizer";
import { SeenKeys } from "@/lib/seen-keys";
import {
  computeQualityReportFromRows,
  createRangeDetector,
  createRowNormalizer,
  isCorruptedNumericToken,
  isNullOrEmpty,
  normalizeRows,
  parseNumericValue,
  parseTimestampMs,
  profileLakehouseTable,
  resolveRowRules,
  rowIdentity,
  type QualityReport,
  type RowRules,
  type SchemaColumn,
  type SensorRangeRule,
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
  /** Columns that identify a record. Only the version ingested last goes to Silver. */
  primaryKey?: string[];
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
  /** Older versions of records that were synced again (see PromoteOptions.primaryKey) */
  supersededRowsCount: number;
  reasonCounts: Record<string, number>;
  /** Text columns recognised as dates or numbers and stored with that type */
  dateColumns?: string[];
  numberColumns?: string[];
  sampleQuarantine: Array<{ reason: string; row: Record<string, unknown> }>;
  qualityBefore: QualityReport;
  qualityAfter?: QualityReport;
}

/** Rows judged for the "before" score. Every row is still cleaned and written. */
const QUALITY_SAMPLE_ROWS = 100_000;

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

interface SplitOptions {
  deduplicate?: boolean;
  dropNullKeys?: boolean;
  filterOutliers?: boolean;
  filterInvalidTimestamps?: boolean;
}

const DATE_TEXT_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

type NumericCheck = SchemaColumn & { range: SensorRangeRule | null };
type RowVerdict = { clean: Record<string, unknown> } | { codes: string[]; reason: string };

/**
 * Judges one normalized row at a time: valid rows go to Silver, dirty, glitched or duplicate
 * rows to Quarantine with the reason. Remembers the rows it has seen to spot duplicates.
 */
function createRowJudge(
  columns: SchemaColumn[],
  rules: RowRules,
  numericChecks: NumericCheck[],
  kinds: Record<string, ColumnKind>,
  opts: SplitOptions
): (row: Record<string, unknown>) => RowVerdict {
  const { deduplicate = true, dropNullKeys = true, filterOutliers = true, filterInvalidTimestamps = true } = opts;
  const { deviceCol, timestampCol, telemetry, minValidMs, maxValidMs } = rules;
  const seen = new SeenKeys();
  const typed = Object.entries(kinds);

  return (row) => {
    const codes: string[] = [];
    const reasons: string[] = [];
    const reject = (code: string, detail = "") => {
      codes.push(code);
      reasons.push(code + detail);
    };

    if (dropNullKeys && telemetry) {
      for (const key of [deviceCol, timestampCol]) {
        if (key && isNullOrEmpty(row[key])) reject(`NULL_KEY:${key}`);
      }
    }

    if (filterInvalidTimestamps && rules.checkTimestamp && timestampCol && !isNullOrEmpty(row[timestampCol])) {
      const tsMs = parseTimestampMs(row[timestampCol]);
      if (tsMs === null || tsMs < minValidMs || tsMs > maxValidMs) reject(`INVALID_TIMESTAMP:${timestampCol}`);
    }

    if (filterOutliers) {
      for (const { name, range } of numericChecks) {
        const val = row[name];
        if (isNullOrEmpty(val)) continue;
        if (isCorruptedNumericToken(val)) {
          reject(`TYPE_CORRUPTION:${name}`);
          continue;
        }
        const num = range ? parseNumericValue(val) : null;
        if (range && num !== null && (num < range.min || num > range.max)) reject(`OUT_OF_RANGE:${name}`, `=${num}`);
      }
    }

    // A leftover text value does not fit the numeric or date column that Silver creates.
    for (const [name, kind] of typed) {
      const val = row[name];
      const fits = kind === "number" ? typeof val === "number" : DATE_TEXT_RE.test(String(val));
      if (val !== null && !fits && !codes.some((code) => code.endsWith(`:${name}`))) reject(`TYPE_CORRUPTION:${name}`);
    }

    if (deduplicate && codes.length === 0 && !seen.add(rowIdentity(row, columns, rules))) reject("DUPLICATE_KEY");

    if (codes.length > 0) return { codes, reason: reasons.join("; ") };
    const clean: Record<string, unknown> = {};
    for (const { name } of columns) {
      const v = row[name];
      clean[name] = typeof v === "string" ? v.trim() : v;
    }
    return { clean };
  };
}

const countReasons = (counts: Record<string, number>, codes: string[]) => {
  for (const code of codes) counts[code] = (counts[code] || 0) + 1;
};

/** Splits rows that are already in memory; promoteBronzeToSilver applies the same rules to a stream. */
export function splitCleanAndDirtyRows(
  rawColumns: SchemaColumn[],
  rawRows: Record<string, unknown>[],
  opts: SplitOptions & { nowMs?: number } = {}
): SplitResult {
  const { columns, rows, kinds } = normalizeRows(rawColumns, rawRows);
  const rules = resolveRowRules(columns, opts.nowMs ?? Date.now());
  const checks = columns.filter(rules.isNumeric).map((col) => {
    const detector = rules.telemetry ? createRangeDetector(col.name) : null;
    if (detector) rows.forEach(detector.add);
    return { ...col, range: detector?.finish() ?? null };
  });
  const judge = createRowJudge(columns, rules, checks, kinds, opts);

  const result: SplitResult = { cleanRows: [], quarantinedRows: [], reasonCounts: {} };
  rows.forEach((row, index) => {
    const verdict = judge(row);
    if ("clean" in verdict) {
      result.cleanRows.push(verdict.clean);
      return;
    }
    countReasons(result.reasonCounts, verdict.codes);
    // Keep the original values, so the user can recognise the row in their file.
    result.quarantinedRows.push({ row: rawRows[index], reason: verdict.reason });
  });
  return result;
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

const QUARANTINE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS silver._quarantine_rows (
    id SERIAL PRIMARY KEY,
    pipeline_id INTEGER,
    source_table TEXT,
    quarantine_reason TEXT,
    raw_payload JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`;
const QUARANTINE_COLUMNS = [
  { name: "source_table", type: "TEXT" },
  { name: "quarantine_reason", type: "TEXT" },
  { name: "raw_payload", type: "JSONB" },
];

/** Rolls back a dry run after it has judged every row. */
class DryRunDone extends Error {}

/**
 * Promotes a whole Bronze table to Silver, whatever its size. The rows are read three times
 * through a cursor: to recognise column types, to check sensor units, and to judge and write.
 * Everything happens in one transaction, so readers see the old table until the new one is
 * complete, and a failure changes nothing.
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

  const counts = { total: 0, clean: 0, quarantined: 0, superseded: 0 };
  const reasonCounts: Record<string, number> = {};
  const sampleQuarantine: QuarantinedRow[] = [];
  let columns: SchemaColumn[] = [];
  let kinds: Record<string, ColumnKind> = {};
  let qualityBefore!: QualityReport;
  let approxSizeBytes = 0;
  let blocked = false;

  const work = inTransaction(async (client) => {
    // Two promotions of the same table must not interleave, nor may an ingest swap the source.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`silver.${targetTable}`]);
    await client.query("SELECT pg_advisory_xact_lock_shared(hashtext($1))", [`bronze.${sourceTable}`]);
    const { rows: colRows } = await client.query(
      `SELECT column_name AS name, data_type AS type
       FROM information_schema.columns
       WHERE table_schema = 'bronze' AND table_name = $1
       ORDER BY ordinal_position`,
      [sourceTable]
    );
    const rawColumns = colRows as SchemaColumn[];
    if (rawColumns.length === 0) {
      throw new Error(`Tabel bronze.${sourceTable} tidak ditemukan di database.`);
    }

    const source = `"bronze".${quoteIdent(sourceTable)}`;
    const keys = (options.primaryKey ?? []).filter((key) => rawColumns.some((c) => c.name === key));
    if (keys.length !== (options.primaryKey ?? []).length) {
      throw new Error(`Kolom kunci tidak ada di bronze.${sourceTable}: ${options.primaryKey?.join(", ")}`);
    }
    const keyList = keys.map(quoteIdent).join(", ");
    const hasIngestTime = rawColumns.some((c) => c.name === "_ingested_at");
    // Records without a key cannot be matched to an older version, so all of them stay.
    const hasKey = keys.map((k) => `${quoteIdent(k)} IS NOT NULL`).join(" AND ");
    const query =
      keys.length > 0
        ? `(SELECT DISTINCT ON (${keyList}) * FROM ${source} WHERE ${hasKey}
            ORDER BY ${keyList}${hasIngestTime ? ', "_ingested_at" DESC' : ""}, ctid DESC)
           UNION ALL SELECT * FROM ${source} WHERE NOT (${hasKey})`
        : `SELECT * FROM ${source}`;

    const { rows: totals } = await client.query(`SELECT COUNT(*)::text AS n FROM ${source}`);
    counts.total = Number(totals[0].n);

    // 1. Recognise numbers and dates from every value
    const normalizer = createRowNormalizer(rawColumns);
    const sample: Record<string, unknown>[] = [];
    let current = 0;
    for await (const batch of readInBatches(client, query)) {
      current += batch.length;
      for (const row of batch) {
        normalizer.add(row);
        if (sample.length < QUALITY_SAMPLE_ROWS) sample.push(row);
      }
    }
    counts.superseded = counts.total - current;
    qualityBefore = computeQualityReportFromRows(rawColumns, sample, current);
    sample.length = 0;

    const normalized = normalizer.finish();
    columns = normalized.columns;
    kinds = normalized.kinds;
    if (mode === "strict" && qualityBefore.score < minScore) {
      blocked = true;
      return;
    }

    // 2. Check which sensor ranges fit the unit of each column
    const rules = resolveRowRules(columns, Date.now());
    const numericColumns = columns.filter(rules.isNumeric);
    const detectors = numericColumns.map((c) => (rules.telemetry ? createRangeDetector(c.name) : null));
    if (rules.telemetry && numericColumns.length > 0) {
      for await (const batch of readInBatches(client, query)) {
        for (const raw of batch) {
          const row = normalized.convert(raw);
          for (const detector of detectors) detector?.add(row);
        }
      }
    }
    const judge = createRowJudge(
      columns,
      rules,
      numericColumns.map((c, i) => ({ ...c, range: detectors[i]?.finish() ?? null })),
      kinds,
      options
    );

    // 3. Judge every row and write it to the new table or to Quarantine
    const target = columns.map((c) => ({
      name: validateColumnIdentifier(c.name),
      type: mapPgColumnType(c.type),
    }));
    const staging = `"silver".${quoteIdent(`_promote_${crypto.randomBytes(8).toString("hex")}`)}`;
    await client.query(`CREATE SCHEMA IF NOT EXISTS "silver"`);
    await client.query(QUARANTINE_TABLE_SQL);
    await client.query(
      `CREATE TABLE ${staging} (${target.map((c) => `${quoteIdent(c.name)} ${c.type}`).join(", ")})`
    );
    // Promoting again judges the same rows again: replace the earlier verdicts. Rows the file
    // loader could not read at all are not in Bronze, so their record must stay.
    await client.query(
      `DELETE FROM silver._quarantine_rows
       WHERE source_table = $1 AND pipeline_id IS NULL AND quarantine_reason NOT LIKE 'MALFORMED_ROW%'`,
      [sourceTable]
    );

    for await (const batch of readInBatches(client, query)) {
      const clean: Record<string, unknown>[] = [];
      const rejected: { source_table: string; quarantine_reason: string; raw_payload: unknown }[] = [];
      for (const raw of batch) {
        const verdict = judge(normalized.convert(raw));
        if ("clean" in verdict) {
          clean.push(verdict.clean);
          continue;
        }
        countReasons(reasonCounts, verdict.codes);
        if (sampleQuarantine.length < 5) sampleQuarantine.push({ row: raw, reason: verdict.reason });
        rejected.push({ source_table: sourceTable, quarantine_reason: verdict.reason, raw_payload: raw });
      }
      await insertRows(client, staging, target, clean);
      await insertRows(client, "silver._quarantine_rows", QUARANTINE_COLUMNS, rejected);
      counts.clean += clean.length;
      counts.quarantined += rejected.length;
    }

    if (counts.clean + counts.quarantined + counts.superseded !== counts.total) {
      throw new Error(
        `Jumlah baris tidak cocok (${counts.total} di Bronze, ${counts.clean} bersih, ` +
          `${counts.quarantined} karantina, ${counts.superseded} versi lama). Tidak ada yang diubah.`
      );
    }
    if (dryRun) throw new DryRunDone();

    // BI views on the old table are dropped with it and recreated after the promotion.
    await client.query(`DROP TABLE IF EXISTS "silver".${quoteIdent(targetTable)} CASCADE`);
    await client.query(`ALTER TABLE ${staging} RENAME TO ${quoteIdent(targetTable)}`);
    const { rows: size } = await client.query(`SELECT pg_table_size($1::regclass)::text AS bytes`, [
      `"silver".${quoteIdent(targetTable)}`,
    ]);
    // LakehouseTable.sizeBytes is a 32-bit column
    approxSizeBytes = Math.min(Number(size[0].bytes), 2_147_483_647);
  });
  await work.catch((err) => {
    if (!(err instanceof DryRunDone)) throw err;
  });

  const columnsOfKind = (kind: string) => Object.keys(kinds).filter((name) => kinds[name] === kind);
  const outcome = {
    success: true,
    sourceTable,
    targetTable,
    mode,
    totalRows: counts.total,
    supersededRowsCount: counts.superseded,
    qualityBefore,
  };

  if (blocked) {
    return {
      ...outcome,
      dryRun,
      promoted: false,
      blockedReason: `Skor kualitas Bronze (${qualityBefore.score}%) di bawah ambang batas mode Strict (${minScore}%). Gunakan mode Clean & Split untuk memisahkan baris kotor ke Quarantine.`,
      cleanRowsCount: qualityBefore.cleanRowsEstimate,
      quarantinedRowsCount: qualityBefore.dirtyRowsEstimate,
      reasonCounts: {},
      sampleQuarantine: [],
    };
  }
  if (dryRun) {
    return {
      ...outcome,
      dryRun: true,
      promoted: false,
      cleanRowsCount: counts.clean,
      quarantinedRowsCount: counts.quarantined,
      reasonCounts,
      sampleQuarantine,
    };
  }

  // 6. Upsert LakehouseTable metadata for SILVER
  const schemaJson = JSON.stringify(
    columns.map((c) => ({ name: c.name, type: mapPgColumnType(c.type) }))
  );
  await prisma.lakehouseTable.upsert({
    where: {
      layer_tableName: {
        layer: "SILVER",
        tableName: targetTable,
      },
    },
    update: {
      rowsCount: counts.clean,
      sizeBytes: approxSizeBytes,
      schema: schemaJson,
      description: `Promoted from bronze.${sourceTable} (${counts.clean} clean, ${counts.quarantined} quarantined)`,
      updatedAt: new Date(),
    },
    create: {
      layer: "SILVER",
      tableName: targetTable,
      displayName: targetTable.replace(/^silver_/i, "").replace(/_/g, " "),
      description: `Promoted from bronze.${sourceTable} (${counts.clean} clean, ${counts.quarantined} quarantined)`,
      schema: schemaJson,
      rowsCount: counts.clean,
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
          cleanRows: counts.clean,
          quarantinedRows: counts.quarantined,
          reasonCounts,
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
          cleanRows: counts.clean,
          quarantinedRows: counts.quarantined,
          reasonCounts,
          promotedAt: new Date().toISOString(),
        }),
      },
    });
  } catch (linErr) {
    console.warn("[SILVER-PROMOTER] Lineage upsert skipped:", linErr);
  }

  await tablePublished("silver", targetTable, options.tenantId);

  // 9. Send quarantine alert notification when bad rows are isolated
  if (counts.quarantined > 0) {
    try {
      const { sendPipelineAlert } = await import("@/lib/alerting");
      const reasonSummary = Object.entries(reasonCounts)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      await sendPipelineAlert({
        pipelineId: 0,
        pipelineName: `Quality Gate: bronze.${sourceTable} → silver.${targetTable}`,
        runId: Date.now() % 1_000_000,
        status: "WARNING",
        rowsOutput: counts.clean,
        quarantinedCount: counts.quarantined,
        errorMessage: reasonSummary ? `Alasan karantina: ${reasonSummary}` : undefined,
      });
    } catch (alertErr) {
      console.warn("[SILVER-PROMOTER] Quarantine alert skipped:", alertErr);
    }
  }

  return {
    ...outcome,
    dryRun: false,
    promoted: true,
    cleanRowsCount: counts.clean,
    quarantinedRowsCount: counts.quarantined,
    reasonCounts,
    dateColumns: columnsOfKind("date"),
    numberColumns: columnsOfKind("number"),
    sampleQuarantine,
    qualityAfter,
  };
}
