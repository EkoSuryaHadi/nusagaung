import crypto from "crypto";
import { Pool, types, type PoolClient, type QueryConfig } from "pg";

/**
 * Direct PostgreSQL access for work Prisma cannot do: reading a table of any size through a
 * cursor, and long transactions that build a table before swapping it in.
 */

const globalForPg = globalThis as unknown as { gaungPgPool?: Pool };

function pool(): Pool {
  if (!globalForPg.gaungPgPool) {
    const url = new URL(process.env.DATABASE_URL || "");
    url.search = ""; // Prisma-only parameters such as ?schema=public
    const created = new Pool({ connectionString: url.toString(), max: parseInt(process.env.PG_POOL_MAX || "10", 10), idleTimeoutMillis: 30_000 });
    created.on("error", (err) => console.error("[PG] Idle connection failed:", err.message));
    globalForPg.gaungPgPool = created;
  }
  return globalForPg.gaungPgPool;
}

/** Runs `work` in one transaction: everything is kept, or nothing is. */
export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL TimeZone = 'UTC'");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch((rollbackErr: Error) => {
      broken = rollbackErr;
    });
    throw err;
  } finally {
    client.release(broken);
  }
}

// Dates stay as PostgreSQL writes them: a JavaScript Date would drop microseconds and
// shift timestamps without a time zone to the server's zone.
const DATE_OIDS = new Set([1082, 1083, 1114, 1184, 1266]);
export const datesAsText: QueryConfig["types"] = {
  getTypeParser: (oid, format) => (DATE_OIDS.has(oid) ? (value) => value : types.getTypeParser(oid, format)),
};

/** Reads a query in batches inside the current transaction. */
export async function* readInBatches(
  client: PoolClient,
  sql: string,
  params: unknown[] = [],
  batchSize = 5000
): AsyncGenerator<Record<string, unknown>[]> {
  const name = `c_${crypto.randomBytes(6).toString("hex")}`;
  await client.query(`DECLARE ${name} NO SCROLL CURSOR FOR ${sql}`, params);
  for (;;) {
    const { rows }: { rows: Record<string, unknown>[] } = await client.query({ text: `FETCH ${batchSize} FROM ${name}`, types: datesAsText });
    if (rows.length === 0) break;
    yield rows;
    if (rows.length < batchSize) break;
  }
  await client.query(`CLOSE ${name}`);
}

/** Reads a query in batches in a read-only transaction of its own, which ends with the loop. */
export async function* readQuery(sql: string, params: unknown[] = []): AsyncGenerator<Record<string, unknown>[]> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL TimeZone = 'UTC'");
    yield* readInBatches(client, sql, params);
  } finally {
    // Also reached when the reader stops early, for example because a download was cancelled.
    const failed = await client.query("ROLLBACK").then(() => undefined, (err: Error) => err);
    client.release(failed);
  }
}

export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** PostgreSQL cannot store NUL characters; one of them would reject the whole batch. */
function jsonValue(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  return typeof value === "string" && value.includes("\0") ? value.replaceAll("\0", "") : value;
}

/** Inserts rows whose keys are the column names. `columns` types must match the table. */
export async function insertRows(
  client: PoolClient,
  table: string,
  columns: { name: string; type: string }[],
  rows: Record<string, unknown>[],
  suffix = ""
): Promise<void> {
  if (rows.length === 0) return;
  const names = columns.map((c) => quoteIdent(c.name)).join(", ");
  const defs = columns.map((c) => `${quoteIdent(c.name)} ${c.type}`).join(", ");
  await client.query(
    `INSERT INTO ${table} (${names}) SELECT ${names} FROM jsonb_to_recordset($1::jsonb) AS r(${defs}) ${suffix}`,
    [JSON.stringify(rows, jsonValue)]
  );
}
