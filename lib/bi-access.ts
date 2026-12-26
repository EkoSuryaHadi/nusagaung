import crypto from "crypto";
import type { PoolClient } from "pg";
import { isPIIColumn } from "@/lib/masking";
import { inTransaction, quoteIdent } from "@/lib/pg";
import { prisma } from "@/lib/prisma";

/**
 * Read-only database access for Power BI and other tools. Each tenant gets its own login and
 * its own schema with a view per Silver and Gold table. The login can read those views and
 * nothing else, so the shared layer schemas stay closed to it. PII is masked in the views.
 */

const roleOf = (tenantId: number) => `gaung_bi_t${tenantId}`;
const schemaOf = (tenantId: number) => `bi_t${tenantId}`;

export interface BiAccess {
  enabled: boolean;
  user: string;
  schema: string;
  database: string;
  views: string[];
}

const maskSql: Record<string, (col: string) => string> = {
  EMAIL: (c) => `regexp_replace(${c}::text, '^(.)[^@]*@', '\\1***@')`,
  PHONE: (c) => `left(${c}::text, 4) || '****'`,
  NIK: (c) => `left(${c}::text, 4) || '************'`,
  CARD: (c) => `left(${c}::text, 4) || '-****-****'`,
};

const viewName = (layer: string, table: string) => {
  const lower = layer.toLowerCase();
  return (table.startsWith(`${lower}_`) ? table : `${lower}_${table}`).slice(0, 63);
};

async function schemaExists(client: PoolClient, schema: string): Promise<boolean> {
  const { rows } = await client.query("SELECT 1 FROM pg_namespace WHERE nspname = $1", [schema]);
  return rows.length > 0;
}

async function syncViews(client: PoolClient, tenantId: number): Promise<void> {
  const schema = schemaOf(tenantId);
  const tables = await prisma.lakehouseTable.findMany({
    where: { tenantId, layer: { in: ["SILVER", "GOLD"] } },
    select: { layer: true, tableName: true },
  });
  const { rows: current } = await client.query(
    `SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS tag
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND c.relkind = 'v'`,
    [schema]
  );
  const tags = new Map<string, string>(current.map((v: { name: string; tag: string }) => [v.name, v.tag]));
  const wanted = new Set<string>();

  for (const { layer, tableName } of tables) {
    const { rows: columns } = await client.query(
      `SELECT a.attname AS name, a.attrelid::text AS oid
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped
       ORDER BY a.attnum`,
      [layer.toLowerCase(), tableName]
    );
    if (columns.length === 0) continue;
    const name = viewName(layer, tableName);
    wanted.add(name);
    const select = columns
      .map((c: { name: string }) => {
        const col = quoteIdent(c.name);
        const pii = isPIIColumn(c.name);
        return pii ? `${maskSql[pii](col)} AS ${col}` : col;
      })
      .join(", ");
    // Replacing a view waits for running reports, so leave views that are already right.
    const tag = crypto.createHash("sha1").update(`${columns[0].oid}:${select}`).digest("hex");
    if (tags.get(name) === tag) continue;
    const view = `${quoteIdent(schema)}.${quoteIdent(name)}`;
    await client.query(`DROP VIEW IF EXISTS ${view}`);
    await client.query(
      `CREATE VIEW ${view} AS SELECT ${select} FROM ${quoteIdent(layer.toLowerCase())}.${quoteIdent(tableName)}`
    );
    await client.query(`COMMENT ON VIEW ${view} IS '${tag}'`);
    await client.query(`GRANT SELECT ON ${view} TO ${roleOf(tenantId)}`);
  }
  for (const name of tags.keys()) {
    if (!wanted.has(name)) await client.query(`DROP VIEW IF EXISTS ${quoteIdent(schema)}.${quoteIdent(name)}`);
  }
}

/** Points the tenant's views at the current tables. Does nothing when BI access is off. */
export async function refreshBiViews(tenantId: number): Promise<void> {
  await inTransaction(async (client) => {
    if (!(await schemaExists(client, schemaOf(tenantId)))) return;
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [schemaOf(tenantId)]);
    await syncViews(client, tenantId);
  });
}

export async function getBiAccess(tenantId: number): Promise<BiAccess> {
  return inTransaction(async (client) => {
    const { rows: views } = await client.query(
      "SELECT table_name AS name FROM information_schema.views WHERE table_schema = $1 ORDER BY 1",
      [schemaOf(tenantId)]
    );
    const { rows: db } = await client.query("SELECT current_database() AS name");
    return {
      enabled: await schemaExists(client, schemaOf(tenantId)),
      user: roleOf(tenantId),
      schema: schemaOf(tenantId),
      database: db[0].name,
      views: views.map((v: { name: string }) => v.name),
    };
  });
}

/** Turns access on, or gives it a new password. The password is not stored and shown only once. */
export async function enableBiAccess(tenantId: number): Promise<BiAccess & { password: string }> {
  const role = roleOf(tenantId);
  const schema = quoteIdent(schemaOf(tenantId));
  const password = crypto.randomBytes(24).toString("base64url");
  await inTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [schemaOf(tenantId)]);
    const { rows } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    // Role statements take no parameters; both values are generated here from safe characters.
    await client.query(
      `${rows.length > 0 ? "ALTER" : "CREATE"} ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 20 PASSWORD '${password}'`
    );
    await client.query(`ALTER ROLE ${role} SET default_transaction_read_only = on`);
    await client.query(`ALTER ROLE ${role} SET statement_timeout = '10min'`);
    await client.query(`ALTER ROLE ${role} SET search_path = ${schema}`);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await client.query(`GRANT USAGE ON SCHEMA ${schema} TO ${role}`);
    await syncViews(client, tenantId);
  });
  return { ...(await getBiAccess(tenantId)), password };
}

export async function disableBiAccess(tenantId: number): Promise<void> {
  const role = roleOf(tenantId);
  await inTransaction(async (client) => {
    const { rows } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    await client.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schemaOf(tenantId))} CASCADE`);
    if (rows.length === 0) return;
    await client.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1", [role]);
    await client.query(`DROP OWNED BY ${role}`);
    await client.query(`DROP ROLE ${role}`);
  });
}
