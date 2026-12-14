import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { Client } from "pg";
import { ingestToBronze } from "@/lib/bronze-ingest";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const {
      dbType = "postgresql",
      type,
      host,
      port,
      database,
      user,
      password,
      schema = "public",
      table,
      sourceName,
      name,
      ssl = false,
      limit = 50000,
    } = body;
    const normalizedType = String(dbType || type || "postgresql").toLowerCase();

    if (!host || !database || !user || !table) {
      return NextResponse.json(
        { error: "Host, Database, Username, dan Tabel wajib diisi" },
        { status: 400 }
      );
    }

    if (normalizedType !== "postgresql" && normalizedType !== "postgres") {
      return NextResponse.json(
        { error: `Tipe database '${normalizedType}' belum didukung untuk impor otomatis.` },
        { status: 400 }
      );
    }

    const client = new Client({
      host: host.trim(),
      port: port ? Number(port) : 5432,
      database: database.trim(),
      user: user.trim(),
      password: password ? String(password) : "",
      connectionTimeoutMillis: 15000,
      ssl: ssl ? { rejectUnauthorized: false } : undefined,
    });

    await client.connect();

    // Sanitize schema and table for query
    const safeSchema = schema.replace(/[^a-zA-Z0-9_]/g, "");
    const safeTable = table.replace(/[^a-zA-Z0-9_]/g, "");

    const query = `SELECT * FROM "${safeSchema}"."${safeTable}" LIMIT ${Math.min(Number(limit) || 50000, 100000)};`;
    const result = await client.query(query);
    await client.end();

    const rows = result.rows;
    const columns = result.fields.map((f) => f.name);

    if (columns.length === 0) {
      return NextResponse.json(
        { error: "Tabel tidak memiliki kolom yang dapat diimpor." },
        { status: 400 }
      );
    }

    // Convert rows to CSV format
    const escapeCsv = (val: any): string => {
      if (val === null || val === undefined) return "";
      if (val instanceof Date) return val.toISOString();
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

    // Save CSV to uploads folder
    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });

    const baseName = (sourceName || name || `${safeTable}_from_${database}`)
      .trim()
      .replace(/[^a-zA-Z0-9_\- ]/g, "");
    const fileName = `${Date.now()}_remotedb_${safeTable}.csv`;
    const filePath = path.join(uploadDir, fileName);

    await writeFile(filePath, Buffer.from(csvContent, "utf-8"));

    // Bronze table name
    let bronzeTable = `bronze_db_${baseName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    if (/^[0-9]/.test(bronzeTable)) bronzeTable = "t_" + bronzeTable;

    // Create DataSource in database
    const source = await prisma.dataSource.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name: baseName,
        type: "DATABASE",
        config: JSON.stringify({
          dbType,
          host,
          port: port ? Number(port) : 5432,
          database,
          schema: safeSchema,
          table: safeTable,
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

    // Ingest into Bronze lakehouse layer
    const bronzeResult = await ingestToBronze(
      filePath,
      source.id,
      Buffer.byteLength(csvContent, "utf-8"),
      bronzeTable
    );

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
