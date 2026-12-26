import { prisma } from "@/lib/prisma";
import { invalidateDashboardCache } from "@/lib/cache";
import { validateColumnIdentifier, validateIdentifier } from "@/lib/queryGuard";
import { resolveTableName } from "@/lib/table-access";
import { tablePublished } from "@/lib/table-published";
import { refineWithAi } from "./ai";
import { gatherEvidence, type Row } from "./evidence";
import { buildPlan, metricsByImportance, needsPreparedTable, type AnalysisPlan } from "./plan";
import { describeChanges, describeResults, prepareRows, type PreparedColumn } from "./prepare";
import { enrichVesselFuel } from "./vessel-fuel";

/**
 * The data analyst runs after automatic cleaning and turns a cleaned table into one that
 * charts can use directly: measure the columns, plan, prepare the table, explain the result.
 */

export interface AnalysisSummary {
  /** where charts should read from, e.g. "gold/viz_penjualan" */
  dataSource: string;
  /** true when the analyst made a separate chart-ready table */
  prepared: boolean;
  columnsBefore: number;
  columnsUsed: number;
  metrics: { label: string; unit?: string; source: string }[];
  results: string[];
  changes: string[];
  usedAi: boolean;
  /** why the AI did not take part */
  aiNotice?: string;
}

interface SavedAnalysis {
  type: typeof ANALYSIS_TYPE;
  plan: AnalysisPlan;
  results: string[];
  changes: string[];
}

const ANALYSIS_TYPE = "DATA_ANALYST";
/** The analyst works in memory; larger tables are charted straight from Silver. */
const MAX_ROWS = parseInt(process.env.ANALYST_MAX_ROWS || "500000", 10);
const BATCH_ROWS = 1000;

async function writeGoldTable(table: string, columns: PreparedColumn[], rows: Row[]) {
  const defs = columns.map((c) => `"${validateColumnIdentifier(c.name)}" ${c.type}`).join(", ");
  const names = columns.map((c) => `"${c.name}"`).join(", ");
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "gold"`);
  // All or nothing: a dashboard on the previous version never sees a half-filled table.
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`DROP TABLE IF EXISTS "gold"."${table}" CASCADE`);
      await tx.$executeRawUnsafe(`CREATE TABLE "gold"."${table}" (${defs})`);
      for (let i = 0; i < rows.length; i += BATCH_ROWS) {
        await tx.$executeRawUnsafe(
          `INSERT INTO "gold"."${table}" (${names}) SELECT ${names} FROM jsonb_to_recordset($1::jsonb) AS r(${defs})`,
          JSON.stringify(rows.slice(i, i + BATCH_ROWS))
        );
      }
    },
    { timeout: 600_000, maxWait: 10_000 }
  );
}

function keepLabels(plan: AnalysisPlan, previous: AnalysisPlan): AnalysisPlan {
  const known = new Map(previous.columns.map((c) => [c.source, c]));
  return {
    ...plan,
    columns: plan.columns.map((c) => {
      const before = c.role === "metric" ? known.get(c.source) : undefined;
      return before ? { ...c, label: before.label, importance: before.importance } : c;
    }),
  };
}

/** Prepares the chart table again after a sync, if the analyst made one from this Silver table. */
export async function refreshAnalysis(table: string, tenantId?: number | null): Promise<void> {
  const link = await prisma.dataLineage.findFirst({
    where: { sourceLayer: "SILVER", sourceTable: table, targetLayer: "GOLD", transform: { contains: ANALYSIS_TYPE } },
    select: { targetTable: true },
  });
  if (!link) return;
  const saved = await loadAnalysis("gold", link.targetTable);
  const meta = await prisma.lakehouseTable.findFirst({
    where: { layer: "GOLD", tableName: link.targetTable },
    select: { displayName: true },
  });
  if (!saved || !meta) return;
  await analyzeSilverTable({
    table,
    tenantId,
    name: meta.displayName.replace(/ \(siap visualisasi\)$/, ""),
    previousPlan: saved.plan,
  });
}

export async function analyzeSilverTable(opts: {
  table: string;
  name: string;
  tenantId?: number | null;
  qualityScore?: number | null;
  /** Labels chosen earlier. With new data the names in charts must stay the same. */
  previousPlan?: AnalysisPlan;
}): Promise<AnalysisSummary> {
  const table = validateIdentifier(opts.table, "Table name");
  const schema = (await prisma.$queryRawUnsafe(
    `SELECT column_name AS name, data_type AS type FROM information_schema.columns
     WHERE table_schema = 'silver' AND table_name = $1 ORDER BY ordinal_position`,
    table
  )) as { name: string; type: string }[];
  if (schema.length === 0) throw new Error(`Tabel silver.${table} tidak ditemukan`);
  const source = (await prisma.$queryRawUnsafe(`SELECT * FROM "silver"."${table}" LIMIT ${MAX_ROWS + 1}`)) as Row[];
  if (source.length > MAX_ROWS) {
    // A chart of only the first rows would show wrong totals.
    return {
      dataSource: `silver/${table}`, prepared: false, columnsBefore: schema.length, columnsUsed: schema.length,
      metrics: [], results: [], changes: [], usedAi: false,
      aiNotice: `Tabel lebih dari ${MAX_ROWS.toLocaleString("id-ID")} baris, jadi grafik memakai seluruh data bersih langsung.`,
    };
  }

  const { evidence, ordered } = gatherEvidence(schema, source);
  const draft = buildPlan(evidence, opts.name);
  const summary = (plan: AnalysisPlan) => ({
    columnsBefore: plan.columns.length,
    columnsUsed: plan.columns.filter((c) => c.role !== "skip").length,
    metrics: metricsByImportance(plan).map((c) => ({ label: c.label, unit: c.unit, source: c.source })),
    changes: describeChanges(plan, evidence),
  });

  if (!needsPreparedTable(draft)) {
    // Business tables already chart well as they are; only report what stands out.
    return { dataSource: `silver/${table}`, prepared: false, ...summary(draft), results: [], usedAi: false };
  }

  const { plan, usedAi, notice } = opts.previousPlan
    ? { plan: keepLabels(draft, opts.previousPlan), usedAi: false, notice: undefined }
    : await refineWithAi(draft, evidence, opts.name);
  const prepared = prepareRows(plan, ordered, evidence);
  const vessel = enrichVesselFuel(plan, evidence, prepared.columns, prepared.rows);
  const { columns, rows } = vessel ?? prepared;
  const finalPlan = vessel?.plan ?? plan;
  const results = [...(vessel?.results ?? []), ...describeResults(finalPlan, evidence, rows)];
  // Counts describe the source table, so the added columns stay out of them.
  const { changes, ...numbers } = summary(plan);

  const base = `viz_${table.replace(/^silver_/i, "")}`.slice(0, 50);
  const target = validateIdentifier(await resolveTableName("GOLD", base, opts.tenantId), "Table name");
  await writeGoldTable(target, columns, rows);

  const meta = {
    schema: JSON.stringify(columns),
    rowsCount: rows.length,
    sizeBytes: Buffer.byteLength(JSON.stringify(rows.slice(0, 50))) * Math.ceil(rows.length / 50),
    description: `Disiapkan agent analisis dari silver.${table} untuk visualisasi`,
    ...(opts.qualityScore != null ? { qualityScore: opts.qualityScore } : {}),
  };
  await prisma.lakehouseTable.upsert({
    where: { layer_tableName: { layer: "GOLD", tableName: target } },
    update: meta,
    create: {
      layer: "GOLD",
      tableName: target,
      displayName: `${opts.name} (siap visualisasi)`,
      ...meta,
      ...(opts.tenantId ? { tenantId: opts.tenantId } : {}),
    },
  });

  const saved: SavedAnalysis = { type: ANALYSIS_TYPE, plan: finalPlan, results, changes };
  const link = { sourceLayer: "SILVER", sourceTable: table, targetLayer: "GOLD", targetTable: target };
  await prisma.dataLineage.upsert({
    where: { sourceLayer_sourceTable_targetLayer_targetTable: link },
    update: { transform: JSON.stringify(saved) },
    create: { ...link, transform: JSON.stringify(saved) },
  });
  if (process.env.REDIS_URL) invalidateDashboardCache().catch(() => {});
  await tablePublished("gold", target, opts.tenantId);

  return { dataSource: `gold/${target}`, prepared: true, ...numbers, changes, results, usedAi, aiNotice: notice };
}

/** The plan saved with a table the analyst prepared, or null for any other table. */
export async function loadAnalysis(layer: string, table: string): Promise<Pick<SavedAnalysis, "plan" | "results"> | null> {
  if (layer.toLowerCase() !== "gold") return null;
  const links = await prisma.dataLineage.findMany({
    where: { targetLayer: "GOLD", targetTable: table },
    select: { transform: true },
    orderBy: { id: "desc" },
  });
  for (const { transform } of links) {
    try {
      const saved = JSON.parse(transform || "null");
      if (saved?.type === ANALYSIS_TYPE && Array.isArray(saved.plan?.columns)) {
        return { plan: saved.plan, results: Array.isArray(saved.results) ? saved.results : [] };
      }
    } catch {
      // Written by something else
    }
  }
  return null;
}
