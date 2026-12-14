/**
 * Unified Remote Relational Database Connector
 * Supports PostgreSQL (`pg`) and MySQL / MariaDB (`mysql2/promise`).
 */

import { Client as PgClient } from "pg";
import mysql from "mysql2/promise";

export type RemoteDbEngine = "postgresql" | "mysql";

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
  throw new Error(
    `Tipe database '${rawType}' belum didukung. Gunakan PostgreSQL atau MySQL/MariaDB.`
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
  return engine === "mysql" ? 3306 : 5432;
}

export async function testRemoteDbConnection(
  cfg: RemoteDbConfig
): Promise<{ latencyMs: number; serverVersion: string; engine: RemoteDbEngine }> {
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
      const tablesRes = await client.query(`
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

      const colsRes = await client.query(`
        SELECT table_schema, table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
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

  // MySQL / MariaDB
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
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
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
      const key = `${row.table_schema}.${row.table_name}`;
      if (!colMap[key]) colMap[key] = [];
      colMap[key].push({ name: row.column_name, type: row.data_type });
    }

    return (tableRows as any[]).map((row) => {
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
    await conn.end().catch(() => {});
  }
}

export async function fetchRemoteDbTableRows(
  cfg: RemoteDbConfig,
  schema: string,
  table: string,
  limit = 50000
): Promise<{ rows: Record<string, unknown>[]; columns: string[]; engine: RemoteDbEngine }> {
  const engine = normalizeDbEngine(cfg.dbType || cfg.type);
  const port = resolvePort(cfg, engine);
  const safeSchema = sanitizeSqlIdent(schema || (engine === "mysql" ? cfg.database : "public"), "Schema");
  const safeTable = sanitizeSqlIdent(table, "Table");
  const safeLimit = Math.min(Math.max(Number(limit) || 50000, 1), 100000);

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
