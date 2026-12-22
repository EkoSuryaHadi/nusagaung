import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier } from "@/lib/queryGuard";

interface QuarantineRow {
  id: number;
  pipeline_id: number | null;
  source_table: string | null;
  quarantine_reason: string | null;
  raw_payload: Record<string, unknown> | null;
  created_at: Date | string;
}

async function ensureQuarantineTable(): Promise<void> {
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "silver"`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS silver._quarantine_rows (
      id SERIAL PRIMARY KEY,
      pipeline_id INTEGER,
      source_table TEXT,
      quarantine_reason TEXT,
      raw_payload JSONB,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
}

async function tenantBronzeTables(tenantId?: number): Promise<string[]> {
  if (!tenantId) return [];
  const tables = await prisma.lakehouseTable.findMany({
    where: { layer: "BRONZE", OR: [{ tenantId }, { tenantId: null }] },
    select: { tableName: true },
  });
  return tables.map((t) => t.tableName);
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureQuarantineTable();

    const { searchParams } = new URL(req.url);
    const rawSourceTable = searchParams.get("sourceTable")?.trim() || "";
    const limitParam = parseInt(searchParams.get("limit") || "100", 10);
    const limit = Math.min(Math.max(Number.isFinite(limitParam) ? limitParam : 100, 1), 500);

    let safeSourceTable: string | null = null;
    if (rawSourceTable) {
      safeSourceTable = validateIdentifier(rawSourceTable, "sourceTable");
    }

    // Resolve Bronze tables belonging to the caller's tenant for isolation
    let allowedTables: string[] | null = null;
    if (session.tenantId) {
      const tenantTables = await prisma.lakehouseTable.findMany({
        where: {
          layer: "BRONZE",
          OR: [{ tenantId: session.tenantId }, { tenantId: null }],
        },
        select: { tableName: true },
      });
      allowedTables = tenantTables.map((t) => t.tableName);
      if (safeSourceTable && !allowedTables.includes(safeSourceTable)) {
        return NextResponse.json(
          { error: "Tabel tidak ditemukan untuk tenant Anda" },
          { status: 404 }
        );
      }
      if (!safeSourceTable && allowedTables.length === 0) {
        return NextResponse.json({ rows: [], total: 0, sourceTables: [] });
      }
    }

    let rows: QuarantineRow[] = [];
    let total = 0;

    if (safeSourceTable) {
      rows = await prisma.$queryRawUnsafe<QuarantineRow[]>(
        `SELECT id, pipeline_id, source_table, quarantine_reason, raw_payload, created_at
         FROM silver._quarantine_rows
         WHERE source_table = $1
         ORDER BY id DESC
         LIMIT ${limit}`,
        safeSourceTable
      );
      const cnt = (await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS cnt FROM silver._quarantine_rows WHERE source_table = $1`,
        safeSourceTable
      )) as Array<{ cnt: number }>;
      total = Number(cnt[0]?.cnt ?? 0);
    } else if (allowedTables) {
      const placeholders = allowedTables.map((_, i) => `$${i + 1}`).join(", ");
      rows = await prisma.$queryRawUnsafe<QuarantineRow[]>(
        `SELECT id, pipeline_id, source_table, quarantine_reason, raw_payload, created_at
         FROM silver._quarantine_rows
         WHERE source_table IN (${placeholders})
         ORDER BY id DESC
         LIMIT ${limit}`,
        ...allowedTables
      );
      const cnt = (await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS cnt FROM silver._quarantine_rows WHERE source_table IN (${placeholders})`,
        ...allowedTables
      )) as Array<{ cnt: number }>;
      total = Number(cnt[0]?.cnt ?? 0);
    } else {
      rows = await prisma.$queryRawUnsafe<QuarantineRow[]>(
        `SELECT id, pipeline_id, source_table, quarantine_reason, raw_payload, created_at
         FROM silver._quarantine_rows
         ORDER BY id DESC
         LIMIT ${limit}`
      );
      const cnt = (await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS cnt FROM silver._quarantine_rows`
      )) as Array<{ cnt: number }>;
      total = Number(cnt[0]?.cnt ?? 0);
    }

    const distinctTables = (await prisma.$queryRawUnsafe(
      `SELECT DISTINCT source_table FROM silver._quarantine_rows WHERE source_table IS NOT NULL ORDER BY source_table ASC`
    )) as Array<{ source_table: string }>;
    const sourceTables = distinctTables
      .map((d) => d.source_table)
      .filter((t) => !allowedTables || allowedTables.includes(t));

    return NextResponse.json({
      rows,
      total,
      sourceTables,
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal memuat baris karantina";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureQuarantineTable();

    const { searchParams } = new URL(req.url);
    const rawId = searchParams.get("id");
    const rawSourceTable = searchParams.get("sourceTable")?.trim() || "";

    if (rawId) {
      const id = Number(rawId);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: "ID baris karantina tidak valid" }, { status: 400 });
      }
      const [row] = await prisma.$queryRawUnsafe<{ source_table: string | null }[]>(
        `SELECT source_table FROM silver._quarantine_rows WHERE id = $1`,
        id
      );
      const owned = await tenantBronzeTables(session.tenantId);
      if (!row?.source_table || !owned.includes(row.source_table)) {
        return NextResponse.json({ error: "Baris karantina tidak ditemukan" }, { status: 404 });
      }
      await prisma.$executeRawUnsafe(`DELETE FROM silver._quarantine_rows WHERE id = $1`, id);
      return NextResponse.json({ success: true, deletedId: id });
    }

    if (rawSourceTable) {
      const safeSourceTable = validateIdentifier(rawSourceTable, "sourceTable");
      if (session.tenantId) {
        const owns = await prisma.lakehouseTable.findFirst({
          where: {
            layer: "BRONZE",
            tableName: safeSourceTable,
            OR: [{ tenantId: session.tenantId }, { tenantId: null }],
          },
          select: { id: true },
        });
        if (!owns) {
          return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
        }
      }
      await prisma.$executeRawUnsafe(
        `DELETE FROM silver._quarantine_rows WHERE source_table = $1`,
        safeSourceTable
      );
      return NextResponse.json({ success: true, clearedTable: safeSourceTable });
    }

    if (session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Tentukan sourceTable atau id, atau login sebagai ADMIN untuk mengosongkan semua" },
        { status: 403 }
      );
    }

    const owned = await tenantBronzeTables(session.tenantId);
    if (owned.length > 0) {
      await prisma.$executeRawUnsafe(
        `DELETE FROM silver._quarantine_rows WHERE source_table IN (${owned.map((_, i) => `$${i + 1}`).join(", ")})`,
        ...owned
      );
    }
    return NextResponse.json({ success: true, clearedAll: true });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal menghapus baris karantina";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
