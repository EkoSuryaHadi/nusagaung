import { invalidateLakehouseCache } from "@/lib/cache";
import { inTransaction, insertRows, quoteIdent } from "@/lib/pg";
import { prisma } from "@/lib/prisma";
import { resolveTableName } from "@/lib/table-access";
import type { StreamEvent } from "@/lib/streaming-buffer";

/**
 * Writes stream events to one Bronze table per source ("stream_<source>"), with a column per
 * payload field, so they can be cleaned, charted and queried like any other data.
 */

const MAX_COLUMNS = 300;
/** A sender that makes up source names must not create tables without end. */
const MAX_TABLES_PER_TENANT = 200;
const OVERFLOW_TABLE = "stream_lainnya";
const FIXED = ["_event_id", "event", "source", "timestamp"];

const asText = (value: unknown): string | null =>
  value === null || value === undefined ? null : typeof value === "object" ? JSON.stringify(value) : String(value);

function columnName(key: string): string {
  const name = key.trim().replace(/[^A-Za-z0-9_\u00C0-\u024F.-]/g, "_").slice(0, 50) || "kolom";
  // Leading underscores mark bookkeeping columns.
  return FIXED.includes(name) || name.startsWith("_") ? `payload_${name.replace(/^_+/, "")}` : name;
}

function tableFor(source: unknown): string {
  const slug = String(source || "tanpa_sumber").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `stream_${slug.slice(0, 40) || "tanpa_sumber"}`;
}

async function storeInTable(tenantId: number, wanted: string, events: StreamEvent[]): Promise<void> {
  let table = await resolveTableName("BRONZE", wanted, tenantId);
  const known = await prisma.lakehouseTable.findFirst({ where: { layer: "BRONZE", tableName: table }, select: { id: true } });
  if (!known) {
    const count = await prisma.lakehouseTable.count({
      where: { layer: "BRONZE", tenantId, tableName: { startsWith: "stream_" } },
    });
    if (count >= MAX_TABLES_PER_TENANT) table = await resolveTableName("BRONZE", OVERFLOW_TABLE, tenantId);
  }

  const { columns, total } = await inTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`bronze.${table}`]);
    const target = `"bronze".${quoteIdent(table)}`;
    await client.query(`CREATE SCHEMA IF NOT EXISTS "bronze"`);
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${target} (
         "_event_id" TEXT PRIMARY KEY, "event" TEXT, "source" TEXT, "timestamp" TEXT,
         "_ingested_at" TIMESTAMPTZ DEFAULT NOW())`
    );
    const { rows: existing } = await client.query(
      `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'bronze' AND table_name = $1`,
      [table]
    );
    const names = new Set<string>(existing.map((c: { name: string }) => c.name));
    const added = new Set<string>();
    const rows = events.map((ev) => {
      const row: Record<string, unknown> = {
        _event_id: ev._event_id,
        event: ev.event,
        source: asText(ev.source),
        timestamp: ev.timestamp,
      };
      const rest: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(ev.payload ?? {})) {
        const name = columnName(key);
        if (name in row || (!names.has(name) && names.size >= MAX_COLUMNS)) {
          rest[key] = value;
          continue;
        }
        if (!names.has(name)) {
          names.add(name);
          added.add(name);
        }
        row[name] = asText(value);
      }
      if (Object.keys(rest).length > 0) {
        row.payload_lainnya = JSON.stringify(rest);
        if (!names.has("payload_lainnya")) {
          names.add("payload_lainnya");
          added.add("payload_lainnya");
        }
      }
      return row;
    });
    for (const name of added) await client.query(`ALTER TABLE ${target} ADD COLUMN IF NOT EXISTS ${quoteIdent(name)} TEXT`);

    const written = [...names].filter((n) => n !== "_ingested_at").map((name) => ({ name, type: "TEXT" }));
    for (let i = 0; i < rows.length; i += 1000) {
      // An event recovered after a crash may already be here.
      await insertRows(client, target, written, rows.slice(i, i + 1000), `ON CONFLICT ("_event_id") DO NOTHING`);
    }
    const { rows: count } = await client.query(`SELECT COUNT(*)::int AS n FROM ${target}`);
    return { columns: written, total: count[0].n as number };
  });

  const entry = { rowsCount: total, schema: JSON.stringify(columns) };
  await prisma.lakehouseTable.upsert({
    where: { layer_tableName: { layer: "BRONZE", tableName: table } },
    update: entry,
    create: {
      ...entry,
      layer: "BRONZE",
      tableName: table,
      tenantId,
      displayName: `Stream ${table.replace(/^stream_/, "").replace(/_/g, " ")}`,
      description: "Event real-time yang masuk lewat API streaming",
    },
  });
  if (process.env.REDIS_URL) invalidateLakehouseCache("bronze", table).catch(() => {});
}

export async function storeStreamEvents(events: StreamEvent[]): Promise<void> {
  const groups = new Map<string, { tenantId: number; table: string; events: StreamEvent[] }>();
  for (const ev of events) {
    if (typeof ev.tenantId !== "number") continue; // the API requires a tenant
    const table = tableFor(ev.source);
    const key = `${ev.tenantId}:${table}`;
    const group = groups.get(key) ?? { tenantId: ev.tenantId, table, events: [] };
    group.events.push(ev);
    groups.set(key, group);
  }
  for (const group of groups.values()) await storeInTable(group.tenantId, group.table, group.events);
}
