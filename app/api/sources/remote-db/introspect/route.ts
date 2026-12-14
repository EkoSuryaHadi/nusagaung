import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { Client } from "pg";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { dbType = "postgresql", type, host, port, database, user, password, ssl = false } = body;
    const normalizedType = String(dbType || type || "postgresql").toLowerCase();

    if (!host || !database || !user) {
      return NextResponse.json(
        { error: "Host, Database, dan Username wajib diisi" },
        { status: 400 }
      );
    }

    if (normalizedType === "postgresql" || normalizedType === "postgres") {
      const client = new Client({
        host: host.trim(),
        port: port ? Number(port) : 5432,
        database: database.trim(),
        user: user.trim(),
        password: password ? String(password) : "",
        connectionTimeoutMillis: 10000,
        ssl: ssl ? { rejectUnauthorized: false } : undefined,
      });

      try {
        await client.connect();

        // 1. Get user tables with estimated live row counts
        const tablesQuery = `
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
        `;
        const tablesRes = await client.query(tablesQuery);

        // 2. Get column definitions
        const colsQuery = `
          SELECT table_schema, table_name, column_name, data_type
          FROM information_schema.columns
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
          ORDER BY table_schema, table_name, ordinal_position;
        `;
        const colsRes = await client.query(colsQuery);

        await client.end();

        // Group columns by "schema.table"
        const colMap: Record<string, { name: string; type: string }[]> = {};
        for (const row of colsRes.rows) {
          const key = `${row.table_schema}.${row.table_name}`;
          if (!colMap[key]) colMap[key] = [];
          colMap[key].push({ name: row.column_name, type: row.data_type });
        }

        const tables = tablesRes.rows.map((row) => {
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

        return NextResponse.json({
          success: true,
          tableCount: tables.length,
          tables,
        });
      } catch (connErr: any) {
        return NextResponse.json(
          { error: `Gagal introspeksi skema database: ${connErr.message}` },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      { error: `Tipe database '${dbType}' belum didukung untuk introspeksi otomatis.` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Introspeksi gagal" }, { status: 500 });
  }
}
