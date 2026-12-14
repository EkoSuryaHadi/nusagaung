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

    const startTime = Date.now();

    if (normalizedType === "postgresql" || normalizedType === "postgres") {
      const client = new Client({
        host: host.trim(),
        port: port ? Number(port) : 5432,
        database: database.trim(),
        user: user.trim(),
        password: password ? String(password) : "",
        connectionTimeoutMillis: 7000,
        ssl: ssl ? { rejectUnauthorized: false } : undefined,
      });

      try {
        await client.connect();
        const testRes = await client.query("SELECT version() as ver;");
        const latency = Date.now() - startTime;
        await client.end();

        return NextResponse.json({
          success: true,
          latencyMs: latency,
          message: `Koneksi berhasil (${latency}ms)`,
          serverVersion: testRes.rows[0]?.ver || "PostgreSQL",
        });
      } catch (connErr: any) {
        return NextResponse.json(
          { error: `Gagal terhubung: ${connErr.message}` },
          { status: 400 }
        );
      }
    }

    // For MySQL and other relational databases via SQLAlchemy driver
    return NextResponse.json(
      {
        error: `Tipe database '${dbType}' memerlukan driver remote khusus. Silakan gunakan PostgreSQL atau pastikan koneksi jaringan terbuka.`,
      },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Uji koneksi gagal" }, { status: 500 });
  }
}
