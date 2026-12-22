import crypto from "crypto";
import path from "path";
import { mkdir, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { fetchRemoteDbTableRows, sanitizeSqlIdent } from "@/lib/remote-db";
import { ingestToBronze } from "@/lib/bronze-ingest";
import { resolveTableName } from "@/lib/table-access";

function getEncryptionKey(): Buffer {
  const secret = process.env.GAUNG_ENCRYPTION_KEY || process.env.SESSION_SECRET || "";
  if (!secret) {
    throw new Error("GAUNG_ENCRYPTION_KEY atau SESSION_SECRET belum dikonfigurasi");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptDbSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptDbSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Format kredensial terenkripsi tidak valid");
  }
  const [ivB64, tagB64, encB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString();
  if (Buffer.isBuffer(val)) return val.toString("utf-8");
  if (typeof val === "object") return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface SyncSourceOptions {
  passwordOverride?: string;
  limitOverride?: number;
  autoPromoteToSilver?: boolean;
  promoteMode?: "clean_and_split" | "strict";
  tenantId?: number | null;
}

export async function syncRemoteDbSource(
  sourceId: number,
  opts: SyncSourceOptions = {}
) {
  const source = await prisma.dataSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new Error("Data source tidak ditemukan");
  if (source.type !== "DATABASE") {
    throw new Error("Sinkronisasi manual hanya didukung untuk sumber bertipe DATABASE");
  }

  let cfg: Record<string, any> = {};
  try {
    cfg = JSON.parse(source.config || "{}");
  } catch {
    throw new Error("Konfigurasi sumber database tidak valid");
  }

  const host = cfg.host;
  const database = cfg.database;
  const user = cfg.user;
  const table = cfg.table;
  const schema = cfg.schema || database || "public";
  const dbType = cfg.dbType;
  const port = cfg.port;
  const ssl = Boolean(cfg.ssl);

  if (!host || !database || !user || !table) {
    throw new Error(
      "Metadata koneksi belum lengkap (host/database/user/table). Silakan import ulang sumber database ini."
    );
  }

  let password = opts.passwordOverride ?? "";
  if (!password && typeof cfg.encryptedPassword === "string" && cfg.encryptedPassword) {
    password = decryptDbSecret(cfg.encryptedPassword);
  }

  await prisma.dataSource.update({
    where: { id: source.id },
    data: { status: "SYNCING" },
  });

  try {
    const safeTable = sanitizeSqlIdent(table, "Table");
    const limit = opts.limitOverride ?? cfg.limit ?? 50000;

    const { rows, columns } = await fetchRemoteDbTableRows(
      { dbType, host, port, database, user, password, ssl },
      schema,
      safeTable,
      limit
    );

    if (columns.length === 0) {
      throw new Error("Tabel remote tidak memiliki kolom yang dapat disinkronkan");
    }

    const csvHeader = columns.map(escapeCsvCell).join(",") + "\n";
    const csvRows = rows
      .map((r) => columns.map((col) => escapeCsvCell(r[col])).join(","))
      .join("\n");
    const csvContent = csvHeader + csvRows;

    const uploadDir = path.join(process.cwd(), "uploads");
    await mkdir(uploadDir, { recursive: true });
    const fileName = `${Date.now()}_sync_${safeTable}.csv`;
    const filePath = path.join(uploadDir, fileName);
    await writeFile(filePath, Buffer.from(csvContent, "utf-8"));

    let bronzeTable =
      typeof cfg.bronzeTable === "string" && cfg.bronzeTable
        ? cfg.bronzeTable
        : `bronze_db_${source.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    if (/^[0-9]/.test(bronzeTable)) bronzeTable = `t_${bronzeTable}`;
    bronzeTable = await resolveTableName("BRONZE", bronzeTable, source.tenantId);

    const bronzeResult = await ingestToBronze(
      filePath,
      source.id,
      Buffer.byteLength(csvContent, "utf-8"),
      bronzeTable,
      opts.tenantId ?? source.tenantId
    );

    const shouldPromote = opts.autoPromoteToSilver ?? Boolean(cfg.autoPromoteToSilver);
    let silverPromotion = null;
    if (bronzeResult.success && shouldPromote) {
      try {
        const { promoteBronzeToSilver } = await import("@/lib/silver-promoter");
        silverPromotion = await promoteBronzeToSilver(bronzeResult.tableName, {
          mode: opts.promoteMode ?? (cfg.promoteMode === "strict" ? "strict" : "clean_and_split"),
          tenantId: opts.tenantId ?? source.tenantId,
        });
      } catch (promErr) {
        console.warn("[SOURCE-SYNC] Auto-promote skipped:", promErr);
      }
    }

    const updated = await prisma.dataSource.update({
      where: { id: source.id },
      data: {
        fileName,
        filePath: fileName,
        fileSize: Buffer.byteLength(csvContent, "utf-8"),
        rowsCount: rows.length,
        columnsCount: columns.length,
        status: bronzeResult.success ? "ACTIVE" : "ERROR",
        lastSyncAt: new Date(),
      },
    });

    return {
      success: bronzeResult.success,
      sourceId: updated.id,
      bronzeTable: bronzeResult.tableName,
      rowsCount: rows.length,
      columnsCount: columns.length,
      quality: bronzeResult.quality ?? null,
      silverPromotion,
      lastSyncAt: updated.lastSyncAt,
    };
  } catch (err) {
    await prisma.dataSource.update({
      where: { id: source.id },
      data: { status: "ERROR" },
    });
    throw err;
  }
}
