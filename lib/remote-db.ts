/**
 * Unified Remote Relational & OLAP Database Connector
 * Supports PostgreSQL (`pg`), MySQL / MariaDB (`mysql2/promise`), and ClickHouse (HTTP/HTTPS JSON).
 */

import { Client as PgClient } from "pg";
import mysql from "mysql2/promise";
import { assertSafeDbHost } from "@/lib/ssrf-guard";

export type RemoteDbEngine = "postgresql" | "mysql" | "clickhouse";

export interface RemoteDbConfig {
  dbType?: string;
  type?: string;
  host: string;
  port?: number | string;
  database: string;
  user: string;
  password?: string;
  ssl?: boolean;
}

export interface IntrospectedTable {
  schema: string;
  name: string;
  fullIdentifier: string;
  columnCount: number;
  estimatedRows: number;
  columns: string[];
  columnDetails: { name: string; type: string }[];
}

export function normalizeDbEngine(rawType?: string): RemoteDbEngine {
  const val = String(rawType || "postgresql").toLowerCase().trim();
  if (val === "postgresql" || val === "postgres" || val === "pg") {
    return "postgresql";
  }
  if (val === "mysql" || val === "mariadb") {
    return "mysql";
  }
  if (val === "clickhouse" || val === "ch") {
    return "clickhouse";
  }
  throw new Error(
    `Tipe database '${rawType}' belum didukung. Gunakan PostgreSQL, MySQL/MariaDB, atau ClickHouse.`
  );
}

export function sanitizeSqlIdent(raw: string, label: string): string {
  const cleaned = String(raw || "").replace(/[^a-zA-Z0-9_]/g, "");
  if (!cleaned) {
    throw new Error(`${label} tidak valid.`);
  }
  return cleaned;
}

function resolvePort(cfg: RemoteDbConfig, engine: RemoteDbEngine): number {
  const parsed = Number(cfg.port);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) {
    return Math.floor(parsed);
  }
  if (engine === "mysql") return 3306;
  if (engine === "clickhouse") return cfg.ssl ? 8443 : 8123;
  return 5432;
}

function escapeSqlLiteral(val: string): string {
  return String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function queryClickHouseJson(
  cfg: RemoteDbConfig,
  sql: string,
  timeoutMs = 15000
): Promise<{ data: Record<string, unknown>[]; meta: { name: string; type: string }[] }> {
  const port = resolvePort(cfg, "clickhouse");
  const rawHost = cfg.host.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const proto = cfg.ssl ? "https" : "http";
  const url = `${proto}://${rawHost}:${port}/?database=${encodeURIComponent(cfg.database.trim())}`;

  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "X-ClickHouse-User": cfg.user.trim(),
    "X-ClickHouse-Database": cfg.database.trim(),
  };
  if (cfg.password) {
    headers["X-ClickHouse-Key"] = String(cfg.password);
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: `${sql.trim().replace(/;$/, "")} FORMAT JSON`,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`ClickHouse HTTP ${res.status}: ${errText.slice(0, 300) || res.statusText}`);
  }

  const json = await res.json();
  return {
    data: Array.isArray(json?.data) ? json.data : [],
    meta: Array.isArray(json?.meta) ? json.meta : [],
  };
}

export async function testRemoteDbConnection(
  cfg: RemoteDbConfig
): Promise<{ latencyMs: number; serverVersion: string; engine: RemoteDbEngine }> {
  await assertSafeDbHost(cfg.host);
  const engine = normalizeDbEngine(cfg.dbType || cfg.type);
  const startTime = Date.now();
  const port = resolvePort(cfg, engine);

  if (engine === "postgresql") {
    const client = new PgClient({
      host: cfg.host.trim(),
      port,
      database: cfg.database.trim(),
      user: cfg.user.trim(),
      password: cfg.password ? String(cfg.password) : "",
      connectionTimeoutMillis: 8000,
      ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
    });
    try {
      await client.connect();
      const res = await client.query("SELECT version() as ver;");
      const latencyMs = Date.now() - startTime;
      return {
        latencyMs,
        serverVersion: res.rows[0]?.ver || "PostgreSQL",
        engine,
      };
    } finally {
      await client.end().catch(() => {});
    }
  }

  if (engine === "clickhouse") {
    const res = await queryClickHouseJson(cfg, "SELECT version() AS ver", 8000);
    const latencyMs = Date.now() - startTime;
    const ver = res.data[0]?.ver ? `ClickHouse ${res.data[0].ver}` : "ClickHouse";
    return {
      latencyMs,
      serverVersion: ver,
      engine,
    };
  }

  // MySQL / MariaDB
  const conn = await mysql.createConnection({
    host: cfg.host.trim(),
    port,
    database: cfg.database.trim(),
    user: cfg.user.trim(),
    password: cfg.password ? String(cfg.password) : "",
    connectTimeout: 8000,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
  });
  try {
    const [rows] = await conn.query("SELECT VERSION() AS ver");
    const latencyMs = Date.now() - startTime;
    const ver = Array.isArray(rows) && rows[0] ? (rows[0] as any).ver : "MySQL / MariaDB";
    return {
      latencyMs,
      serverVersion: String(ver),
      engine,
    };
  } finally {
    await conn.end().catch(() => {});
  }
}

export async function introspectRemoteDb(
  cfg: RemoteDbConfig
): Promise<IntrospectedTable[]> {
  await assertSafeDbHost(cfg.host);
  const engine = normalizeDbEngine(cfg.dbType || cfg.type);
  const port = resolvePort(cfg, engine);

  if (engine === "postgresql") {
    const client = new PgClient({
      host: cfg.host.trim(),
      port,
      database: cfg.database.trim(),
      user: cfg.user.trim(),
      password: cfg.password ? String(cfg.password) : "",
      connectionTimeoutMillis: 10000,
      ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
    });
    try {
      await client.connect();
      let tablesRes;
      try {
        tablesRes = await client.query(`
          SELECT
            t.table_schema,
            t.table_name,
            COALESCE(s.n_live_tup, 0)::bigint AS estimated_rows
          FROM information_schema.tables t
          LEFT JOIN pg_stat_user_tables s
            ON s.schemaname = t.table_schema AND s.relname = t.table_name
          WHERE t.table_type = 'BASE TABLE'
            AND t.table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
          ORDER BY t.table_schema, t.table_name;
        `);
      } catch {
        // Fallback for PG-wire compatible engines without pg_stat_user_tables (e.g. ClickHouse :9005, CockroachDB)
        tablesRes = await client.query(`
          SELECT table_schema, table_name, 0 AS estimated_rows
          FROM information_schema.tables
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast', 'system')
          ORDER BY table_schema, table_name;
        `);
      }

      const colsRes = await client.query(`
        SELECT table_schema, table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast', 'system')
        ORDER BY table_schema, table_name, ordinal_position;
      `);

      const colMap: Record<string, { name: string; type: string }[]> = {};
      for (const row of colsRes.rows) {
        const key = `${row.table_schema}.${row.table_name}`;
        if (!colMap[key]) colMap[key] = [];
        colMap[key].push({ name: row.column_name, type: row.data_type });
      }

      return tablesRes.rows.map((row) => {
        const full = `${row.table_schema}.${row.table_name}`;
        const columns = colMap[full] || [];
        return {
          schema: row.table_schema,
          name: row.table_name,
          fullIdentifier: full,
          columnCount: columns.length,
          estimatedRows: Number(row.estimated_rows || 0),
          columns: columns.map((c) => c.name),
          columnDetails: columns,
        };
      });
    } finally {
      await client.end().catch(() => {});
    }
  }

  if (engine === "clickhouse") {
    const dbName = cfg.database.trim();
    const safeDbLit = escapeSqlLiteral(dbName);
    const tablesRes = await queryClickHouseJson(
      cfg,
      `SELECT database AS table_schema, name AS table_name, coalesce(total_rows, 0) AS estimated_rows
       FROM system.tables
       WHERE database = '${safeDbLit}' AND is_temporary = 0
       ORDER BY name`,
      12000
    );
    const colsRes = await queryClickHouseJson(
      cfg,
      `SELECT database AS table_schema, table AS table_name, name AS column_name, type AS data_type
       FROM system.columns
       WHERE database = '${safeDbLit}'
       ORDER BY table, position`,
      12000
    );

    const colMap: Record<string, { name: string; type: string }[]> = {};
    for (const row of colsRes.data) {
      const key = `${row.table_schema}.${row.table_name}`;
      if (!colMap[key]) colMap[key] = [];
      colMap[key].push({ name: String(row.column_name), type: String(row.data_type) });
    }

    return tablesRes.data.map((row) => {
      const full = `${row.table_schema}.${row.table_name}`;
      const columns = colMap[full] || [];
      return {
        schema: String(row.table_schema),
        name: String(row.table_name),
        fullIdentifier: full,
        columnCount: columns.length,
        estimatedRows: Number(row.estimated_rows || 0),
        columns: columns.map((c) => c.name),
        columnDetails: columns,
      };
    });
  }

  // MySQL / MariaDB (also compatible with ClickHouse MySQL-wire :9004)
  const dbName = cfg.database.trim();
  const conn = await mysql.createConnection({
    host: cfg.host.trim(),
    port,
    database: dbName,
    user: cfg.user.trim(),
    password: cfg.password ? String(cfg.password) : "",
    connectTimeout: 10000,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
  });
  try {
    const [tableRows] = await conn.query(
      `SELECT TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name, COALESCE(TABLE_ROWS, 0) AS estimated_rows
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME`,
      [dbName]
    );

    const [colRows] = await conn.query(
      `SELECT TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name, COLUMN_NAME AS column_name, DATA_TYPE AS data_type
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [dbName]
    );

    const colMap: Record<string, { name: string; type: string }[]> = {};
    for (const row of colRows as any[]) {
      const schemaVal = row.table_schema ?? row.TABLE_SCHEMA ?? dbName;
      const tableVal = row.table_name ?? row.TABLE_NAME;
      const colVal = row.column_name ?? row.COLUMN_NAME;
      const typeVal = row.data_type ?? row.DATA_TYPE ?? "TEXT";
      const key = `${schemaVal}.${tableVal}`;
      if (!colMap[key]) colMap[key] = [];
      colMap[key].push({ name: String(colVal), type: String(typeVal) });
    }

    return (tableRows as any[]).map((row) => {
      const schemaVal = String(row.table_schema ?? row.TABLE_SCHEMA ?? dbName);
      const tableVal = String(row.table_name ?? row.TABLE_NAME);
      const full = `${schemaVal}.${tableVal}`;
      const columns = colMap[full] || [];
      return {
        schema: schemaVal,
        name: tableVal,
        fullIdentifier: full,
        columnCount: columns.length,
        estimatedRows: Number(row.estimated_rows ?? row.TABLE_ROWS ?? 0),
        columns: columns.map((c) => c.name),
        columnDetails: columns,
      };
    });
  } finally {
    await conn.end().catch(() => {});
  }
}

export async function fetchRemoteDbTableRows(
  cfg: RemoteDbConfig,
  schema: string,
  table: string,
  limit = 50000
): Promise<{ rows: Record<string, unknown>[]; columns: string[]; engine: RemoteDbEngine }> {
  await assertSafeDbHost(cfg.host);
  const engine = normalizeDbEngine(cfg.dbType || cfg.type);
  const port = resolvePort(cfg, engine);
  const safeSchema = sanitizeSqlIdent(
    schema || (engine === "mysql" || engine === "clickhouse" ? cfg.database : "public"),
    "Schema"
  );
  const safeTable = sanitizeSqlIdent(table, "Table");
  const safeLimit = Math.min(Math.max(Number(limit) || 50000, 1), 100000);

  if (engine === "clickhouse") {
    const res = await queryClickHouseJson(
      cfg,
      `SELECT * FROM \`${safeSchema}\`.\`${safeTable}\` LIMIT ${safeLimit}`,
      30000
    );
    const colNames =
      res.meta.length > 0
        ? res.meta.map((m) => m.name)
        : res.data[0]
        ? Object.keys(res.data[0])
        : [];
    return {
      rows: res.data,
      columns: colNames,
      engine,
    };
  }

  if (engine === "postgresql") {
    const client = new PgClient({
      host: cfg.host.trim(),
      port,
      database: cfg.database.trim(),
      user: cfg.user.trim(),
      password: cfg.password ? String(cfg.password) : "",
      connectionTimeoutMillis: 15000,
      ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
    });
    try {
      await client.connect();
      const result = await client.query(
        `SELECT * FROM "${safeSchema}"."${safeTable}" LIMIT ${safeLimit};`
      );
      return {
        rows: result.rows,
        columns: result.fields.map((f) => f.name),
        engine,
      };
    } finally {
      await client.end().catch(() => {});
    }
  }

  // MySQL / MariaDB
  const conn = await mysql.createConnection({
    host: cfg.host.trim(),
    port,
    database: cfg.database.trim(),
    user: cfg.user.trim(),
    password: cfg.password ? String(cfg.password) : "",
    connectTimeout: 15000,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
  });
  try {
    const [rows, fields] = await conn.query(
      `SELECT * FROM \`${safeSchema}\`.\`${safeTable}\` LIMIT ${safeLimit}`
    );
    const colNames = Array.isArray(fields)
      ? fields.map((f: any) => f.name)
      : Array.isArray(rows) && rows[0]
      ? Object.keys(rows[0] as Record<string, unknown>)
      : [];
    return {
      rows: Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [],
      columns: colNames,
      engine,
    };
  } finally {
    await conn.end().catch(() => {});
  }
}
