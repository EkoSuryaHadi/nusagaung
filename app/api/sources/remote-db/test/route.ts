import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { testRemoteDbConnection } from "@/lib/remote-db";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { host, database, user } = body ?? {};

    if (!host || !database || !user) {
      return NextResponse.json(
        { error: "Host, Database, dan Username wajib diisi" },
        { status: 400 }
      );
    }

    try {
      const result = await testRemoteDbConnection(body);
      const engineLabel =
        result.engine === "clickhouse"
          ? "ClickHouse"
          : result.engine === "mysql"
          ? "MySQL/MariaDB"
          : "PostgreSQL";
      return NextResponse.json({
        success: true,
        engine: result.engine,
        latencyMs: result.latencyMs,
        message: `Koneksi ${engineLabel} berhasil (${result.latencyMs}ms)`,
        version: result.serverVersion,
        serverVersion: result.serverVersion,
      });
    } catch (connErr: any) {
      return NextResponse.json(
        { error: `Gagal terhubung: ${connErr.message}` },
        { status: 400 }
      );
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Uji koneksi gagal" }, { status: 500 });
  }
}
