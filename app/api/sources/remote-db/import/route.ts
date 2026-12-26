import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { unlink } from "fs/promises";
import { ingestToBronze } from "@/lib/bronze-ingest";
import { sanitizeSqlIdent } from "@/lib/remote-db";
import { encryptDbSecret, pullRemoteTable } from "@/lib/source-sync";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const {
      dbType,
      type,
      host,
      port,
      database,
      user,
      schema,
      table,
      sourceName,
      name,
      limit,
    } = body ?? {};

    if (!host || !database || !user || !table) {
      return NextResponse.json(
        { error: "Host, Database, Username, dan Tabel wajib diisi" },
        { status: 400 }
      );
    }

    const rawEngineStr = String(dbType || type || "").toLowerCase();
    const defaultSchema =
      rawEngineStr.includes("mysql") ||
      rawEngineStr.includes("maria") ||
      rawEngineStr.includes("clickhouse") ||
      rawEngineStr === "ch"
        ? database
        : "public";

    const rowLimit = Math.max(0, Math.floor(Number(limit) || 0)) || null;
    const cursorColumn = typeof body?.cursorColumn === "string" && body.cursorColumn ? body.cursorColumn : undefined;
    const pulled = await pullRemoteTable(
      body,
      schema || defaultSchema,
      table,
      `remotedb_${sanitizeSqlIdent(table, "Table")}`,
      { limit: rowLimit, cursorColumn }
    );
    const { columns, engine, fileName, filePath, bytes } = pulled;

    if (columns.length === 0) {
      await unlink(filePath).catch(() => {});
      return NextResponse.json(
        { error: "Tabel tidak memiliki kolom yang dapat diimpor." },
        { status: 400 }
      );
    }

    const safeSchema = sanitizeSqlIdent(
      schema || (engine === "mysql" || engine === "clickhouse" ? database : "public"),
      "Schema"
    );
    const safeTable = sanitizeSqlIdent(table, "Table");
    const baseName = (sourceName || name || `${safeTable}_from_${database}`)
      .trim()
      .replace(/[^a-zA-Z0-9_\- ]/g, "");

    let bronzeTable = `bronze_db_${baseName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    if (/^[0-9]/.test(bronzeTable)) bronzeTable = "t_" + bronzeTable;
    bronzeTable = await resolveTableName("BRONZE", bronzeTable, session.tenantId);

    let encryptedPassword: string | undefined;
    if (typeof body?.password === "string" && body.password.length > 0) {
      try {
        encryptedPassword = encryptDbSecret(body.password);
      } catch (encErr) {
        console.warn("[REMOTE-DB] Could not encrypt password for re-sync:", encErr);
      }
    }

    const source = await prisma.dataSource.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name: baseName,
        type: "DATABASE",
        config: JSON.stringify({
          dbType: engine,
          host,
          port: port
            ? Number(port)
            : engine === "clickhouse"
            ? 8123
            : engine === "mysql"
            ? 3306
            : 5432,
          database,
          user,
          ssl: Boolean(body?.ssl),
          encryptedPassword,
          schema: safeSchema,
          table: safeTable,
          bronzeTable,
          limit: rowLimit,
          sourceColumns: columns,
          ...(cursorColumn ? { syncMode: "incremental", cursorColumn, lastCursor: pulled.lastCursor } : {}),
          autoPromoteToSilver: Boolean(body?.autoPromoteToSilver),
          promoteMode: body?.promoteMode === "strict" ? "strict" : "clean_and_split",
          importedAt: new Date().toISOString(),
        }),
        fileName,
        fileSize: Math.min(bytes, 2_147_483_647),
        filePath: fileName,
        status: "ACTIVE",
        rowsCount: pulled.rows,
        columnsCount: columns.length,
        lastSyncAt: new Date(),
      },
    });

    const bronzeResult = await ingestToBronze(
      filePath,
      source.id,
      bytes,
      bronzeTable,
      session.tenantId
    );

    if (!bronzeResult.success) {
      await prisma.dataSource.update({ where: { id: source.id }, data: { status: "ERROR" } });
      throw new Error("Isi tabel tidak bisa diproses. Coba lagi sebentar lagi.");
    }

    let silverPromotion = null;
    if (bronzeResult.success && body?.autoPromoteToSilver) {
      try {
        const { promoteBronzeToSilver } = await import("@/lib/silver-promoter");
        silverPromotion = await promoteBronzeToSilver(bronzeResult.tableName, {
          mode: body?.promoteMode === "strict" ? "strict" : "clean_and_split",
          tenantId: session.tenantId,
        });
      } catch (promErr) {
        console.warn("[REMOTE-DB] Auto-promote to Silver failed:", promErr);
      }
    }

    return NextResponse.json({
      success: true,
      id: source.id,
      name: source.name,
      rowsCount: bronzeResult.totalRows,
      source,
      bronzeTable: bronzeResult.tableName,
      rows: bronzeResult.totalRows,
      rejectedRows: bronzeResult.rejectedRows,
      columnsCount: columns.length,
      columns,
      quality: bronzeResult.quality ?? null,
      silverPromotion,
      preview: pulled.preview,
    });
  } catch (err: any) {
    console.error("[REMOTE-DB] Import error:", err);
    return NextResponse.json(
      { error: err.message || "Gagal mengimpor tabel database remote" },
      { status: 500 }
    );
  }
}
