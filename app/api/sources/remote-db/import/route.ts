import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveTableName } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { ingestToBronze } from "@/lib/bronze-ingest";
import { fetchRemoteDbTableRows, sanitizeSqlIdent } from "@/lib/remote-db";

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
      limit = 50000,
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

    const { rows, columns, engine } = await fetchRemoteDbTableRows(
      body,
      schema || defaultSchema,
      table,
      limit
    );

    if (columns.length === 0) {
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

    // Convert rows to CSV format
    const escapeCsv = (val: any): string => {
      if (val === null || val === undefined) return "";
      if (val instanceof Date) return val.toISOString();
      if (Buffer.isBuffer(val)) return val.toString("utf-8");
      if (typeof val === "object") return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const csvHeader = columns.map(escapeCsv).join(",") + "\n";
    const csvRows = rows.map((r) => columns.map((col) => escapeCsv(r[col])).join(",")).join("\n");
    const csvContent = csvHeader + csvRows;

    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });

    const baseName = (sourceName || name || `${safeTable}_from_${database}`)
      .trim()
      .replace(/[^a-zA-Z0-9_\- ]/g, "");
    const fileName = `${Date.now()}_remotedb_${safeTable}.csv`;
    const filePath = path.join(uploadDir, fileName);

    await writeFile(filePath, Buffer.from(csvContent, "utf-8"));

    let bronzeTable = `bronze_db_${baseName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    if (/^[0-9]/.test(bronzeTable)) bronzeTable = "t_" + bronzeTable;
    bronzeTable = await resolveTableName("BRONZE", bronzeTable, session.tenantId);

    const { encryptDbSecret } = await import("@/lib/source-sync");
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
          limit,
          autoPromoteToSilver: Boolean(body?.autoPromoteToSilver),
          promoteMode: body?.promoteMode === "strict" ? "strict" : "clean_and_split",
          importedAt: new Date().toISOString(),
        }),
        fileName,
        fileSize: Buffer.byteLength(csvContent, "utf-8"),
        filePath: fileName,
        status: "ACTIVE",
        rowsCount: rows.length,
        columnsCount: columns.length,
        lastSyncAt: new Date(),
      },
    });

    const bronzeResult = await ingestToBronze(
      filePath,
      source.id,
      Buffer.byteLength(csvContent, "utf-8"),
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
      rowsCount: rows.length,
      source,
      bronzeTable: bronzeResult.tableName,
      rows: rows.length,
      columnsCount: columns.length,
      columns,
      quality: bronzeResult.quality ?? null,
      silverPromotion,
      preview: rows.slice(0, 5),
    });
  } catch (err: any) {
    console.error("[REMOTE-DB] Import error:", err);
    return NextResponse.json(
      { error: err.message || "Gagal mengimpor tabel database remote" },
      { status: 500 }
    );
  }
}
