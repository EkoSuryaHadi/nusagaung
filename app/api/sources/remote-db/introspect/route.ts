import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { introspectRemoteDb } from "@/lib/remote-db";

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
      const tables = await introspectRemoteDb(body);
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
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Introspeksi gagal" }, { status: 500 });
  }
}
