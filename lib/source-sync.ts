import crypto from "crypto";
import path from "path";
import { mkdir, open, unlink, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { readRemoteDbTable, sanitizeSqlIdent, type RemoteDbConfig, type RemoteReadOptions } from "@/lib/remote-db";
import { ingestToBronze, type BronzeIngestOptions } from "@/lib/bronze-ingest";
import type { QualityReport } from "@/lib/data-quality";
import { downloadGoogleSheet } from "@/lib/google-sheets";
import type { PromoteResult } from "@/lib/silver-promoter";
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

function csvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const text =
    val instanceof Date ? val.toISOString()
    : Buffer.isBuffer(val) ? val.toString("utf-8")
    : typeof val === "object" ? JSON.stringify(val)
    : String(val);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface RemotePull {
  fileName: string;
  filePath: string;
  bytes: number;
  rows: number;
  columns: string[];
  engine: string;
  /** Highest value of the cursor column in this file */
  lastCursor: string | null;
  preview: Record<string, unknown>[];
}

/** Copies a remote table, or the part a sync still needs, to a CSV file in uploads/. */
export async function pullRemoteTable(
  cfg: RemoteDbConfig,
  schema: string,
  table: string,
  label: string,
  options: RemoteReadOptions = {}
): Promise<RemotePull> {
  const uploadDir = path.join(process.cwd(), "uploads");
  await mkdir(uploadDir, { recursive: true });
  const fileName = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}_${label}.csv`;
  const filePath = path.join(uploadDir, fileName);
  const file = await open(filePath, "w");
  let rows = 0;
  let bytes = 0;
  let lastCursor: string | null = null;
  let headerWritten = false;
  const preview: Record<string, unknown>[] = [];
  const write = async (text: string) => {
    const data = Buffer.from(text, "utf-8");
    await file.writeFile(data);
    bytes += data.length;
  };

  try {
    const { columns, engine } = await readRemoteDbTable(
      cfg,
      schema,
      table,
      async (batch, names) => {
        const cursorIndex = options.cursorColumn ? names.indexOf(options.cursorColumn) : -1;
        if (options.cursorColumn && cursorIndex < 0) {
          throw new Error(`Kolom acuan "${options.cursorColumn}" tidak ada di tabel sumber.`);
        }
        if (!headerWritten) {
          await write(names.map(csvCell).join(",") + "\n");
          headerWritten = true;
        }
        await write(batch.map((row) => row.map(csvCell).join(",") + "\n").join(""));
        rows += batch.length;
        for (const row of batch.slice(0, 5 - preview.length)) {
          preview.push(Object.fromEntries(names.map((n, i) => [n, row[i]])));
        }
        if (cursorIndex >= 0) {
          // Rows arrive in cursor order, with empty values at either end.
          const last = batch.findLast((row) => row[cursorIndex] !== null && row[cursorIndex] !== undefined);
          if (last) lastCursor = String(last[cursorIndex]);
        }
      },
      options
    );
    if (!headerWritten && columns.length > 0) await write(columns.map(csvCell).join(",") + "\n");
    return { fileName, filePath, bytes, rows, columns, engine, lastCursor, preview };
  } catch (err) {
    await unlink(filePath).catch(() => {});
    throw err;
  } finally {
    await file.close();
  }
}

export interface SyncSourceOptions {
  passwordOverride?: string;
  limitOverride?: number;
  autoPromoteToSilver?: boolean;
  promoteMode?: "clean_and_split" | "strict";
  tenantId?: number | null;
}

export interface SyncResult {
  success: boolean;
  sourceId: number;
  bronzeTable: string;
  /** Rows in the Bronze table after the sync */
  rowsCount: number;
  /** Rows this sync brought in */
  newRows: number;
  rejectedRows: number;
  columnsCount: number;
  quality: QualityReport | null;
  silverPromotion: PromoteResult | null;
  /** Set when the data arrived in Bronze but could not be cleaned */
  silverError?: string;
  lastSyncAt: Date | null;
}

type SourceConfig = Record<string, any>;

export class SyncInProgressError extends Error {
  constructor() {
    super("Sinkronisasi sumber ini masih berjalan.");
  }
}

interface Fetched {
  fileName: string;
  filePath: string;
  bytes: number;
  rows: number;
  columns: string[];
  configChanges: SourceConfig;
  ingest: BronzeIngestOptions;
}

async function fetchDatabase(cfg: SourceConfig, opts: SyncSourceOptions, hasBronze: boolean): Promise<Fetched> {
  const { host, database, user, table, dbType, port } = cfg;
  if (!host || !database || !user || !table) {
    throw new Error(
      "Metadata koneksi belum lengkap (host/database/user/table). Silakan import ulang sumber database ini."
    );
  }
  let password = opts.passwordOverride ?? "";
  if (!password && typeof cfg.encryptedPassword === "string" && cfg.encryptedPassword) {
    password = decryptDbSecret(cfg.encryptedPassword);
  }
  const incremental = cfg.syncMode === "incremental" && cfg.cursorColumn;
  // Without the earlier rows in Bronze, only a full read gives a complete table.
  const from = incremental && hasBronze ? (cfg.lastCursor ?? null) : null;
  const pull = await pullRemoteTable(
    { dbType, host, port, database, user, password, ssl: Boolean(cfg.ssl) },
    cfg.schema || database || "public",
    sanitizeSqlIdent(table, "Table"),
    `sync_${sanitizeSqlIdent(table, "Table")}`,
    {
      limit: opts.limitOverride ?? cfg.limit ?? null,
      ...(incremental ? { cursorColumn: cfg.cursorColumn, from } : {}),
    }
  );
  return {
    ...pull,
    configChanges: incremental && pull.lastCursor !== null ? { lastCursor: pull.lastCursor } : {},
    // The read starts at the last value seen, so its rows come in again and replace the old ones.
    ingest: from !== null ? { append: true, replaceWhere: { column: cfg.cursorColumn, value: from } } : {},
  };
}

async function fetchSheet(cfg: SourceConfig): Promise<Fetched> {
  const url = cfg.sheetUrl || cfg.exportUrl;
  if (!url) throw new Error("Link Google Sheets tidak tersimpan. Silakan impor ulang sumber ini.");
  const { csv, records, columns } = await downloadGoogleSheet(url);
  const uploadDir = path.join(process.cwd(), "uploads");
  await mkdir(uploadDir, { recursive: true });
  const fileName = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}_sync_sheet.csv`;
  const filePath = path.join(uploadDir, fileName);
  await writeFile(filePath, csv, "utf-8");
  return { fileName, filePath, bytes: Buffer.byteLength(csv), rows: records.length, columns, configChanges: {}, ingest: {} };
}

/** The loader may have cleaned up a column name; both lists have the same order. */
function bronzeName(sourceColumn: string, sourceColumns: string[], bronzeColumns: { name: string }[]): string {
  const index = sourceColumns.indexOf(sourceColumn);
  if (index < 0) throw new Error(`Kolom kunci "${sourceColumn}" tidak ada di sumber.`);
  return bronzeColumns[index].name;
}

/** Fetches a source again into Bronze and, when asked, on to Silver. */
export async function syncSource(sourceId: number, opts: SyncSourceOptions = {}): Promise<SyncResult> {
  const source = await prisma.dataSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new Error("Data source tidak ditemukan");
  if (source.type !== "DATABASE" && source.type !== "GOOGLE_SHEETS") {
    throw new Error("Sinkronisasi hanya didukung untuk sumber database dan Google Sheets");
  }
  let cfg: SourceConfig;
  try {
    cfg = JSON.parse(source.config || "{}");
  } catch {
    throw new Error("Konfigurasi sumber tidak valid");
  }

  const claimed = await prisma.dataSource.updateMany({
    where: { id: source.id, status: { not: "SYNCING" } },
    data: { status: "SYNCING" },
  });
  if (claimed.count === 0) throw new SyncInProgressError();

  try {
    const tenantId = opts.tenantId ?? source.tenantId;
    const prefix = source.type === "DATABASE" ? "bronze_db_" : "bronze_gs_";
    const wanted = cfg.bronzeTable || `${prefix}${source.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    const bronzeTable = await resolveTableName(
      "BRONZE",
      /^[0-9]/.test(wanted) ? `t_${wanted}` : wanted,
      source.tenantId
    );
    const existing = await prisma.lakehouseTable.findFirst({
      where: { layer: "BRONZE", tableName: bronzeTable },
      select: { rowsCount: true },
    });

    const fetched =
      source.type === "DATABASE"
        ? await fetchDatabase(cfg, opts, Boolean(existing?.rowsCount))
        : await fetchSheet(cfg);

    if (fetched.rows === 0 && existing?.rowsCount) {
      await unlink(fetched.filePath).catch(() => {});
      if (!fetched.ingest.append) {
        throw new Error("Sumber tidak mengembalikan satu baris pun. Data sebelumnya tetap dipertahankan.");
      }
      const unchanged = await prisma.dataSource.update({
        where: { id: source.id },
        data: { status: "ACTIVE", lastSyncAt: new Date() },
      });
      return {
        success: true, sourceId: source.id, bronzeTable, rowsCount: existing.rowsCount, newRows: 0,
        rejectedRows: 0, columnsCount: source.columnsCount ?? 0, quality: null, silverPromotion: null,
        lastSyncAt: unchanged.lastSyncAt,
      };
    }

    const bronze = await ingestToBronze(
      fetched.filePath, source.id, fetched.bytes, bronzeTable, tenantId, fetched.ingest
    );
    if (!bronze.success) {
      await unlink(fetched.filePath).catch(() => {});
      throw new Error(bronze.error || "Data tidak bisa disimpan ke Bronze");
    }

    const primaryKey: string[] =
      cfg.syncMode === "incremental" && Array.isArray(cfg.primaryKey)
        ? cfg.primaryKey.map((key: string) => bronzeName(key, fetched.columns, bronze.columns))
        : [];
    let silverPromotion: PromoteResult | null = null;
    let silverError: string | undefined;
    if (opts.autoPromoteToSilver ?? Boolean(cfg.autoPromoteToSilver)) {
      try {
        const { promoteBronzeToSilver } = await import("@/lib/silver-promoter");
        silverPromotion = await promoteBronzeToSilver(bronze.tableName, {
          mode: opts.promoteMode ?? (cfg.promoteMode === "strict" ? "strict" : "clean_and_split"),
          tenantId,
          primaryKey,
        });
        if (silverPromotion.promoted) {
          const { refreshAnalysis } = await import("@/lib/data-analyst/agent");
          await refreshAnalysis(silverPromotion.targetTable, tenantId);
        } else {
          silverError = silverPromotion.blockedReason;
        }
      } catch (err) {
        console.warn("[SOURCE-SYNC] Promotion failed:", err);
        silverError = err instanceof Error ? err.message : String(err);
      }
    }

    const updated = await prisma.dataSource.update({
      where: { id: source.id },
      data: {
        fileName: fetched.fileName,
        filePath: fetched.fileName,
        fileSize: Math.min(fetched.bytes, 2_147_483_647),
        rowsCount: bronze.totalRows,
        columnsCount: bronze.columns.length,
        // Only now: after a failure the next sync must start from the old position.
        config: JSON.stringify({
          ...cfg,
          ...fetched.configChanges,
          sourceColumns: fetched.columns,
          primaryKeyColumns: primaryKey,
          bronzeTable: bronze.tableName,
        }),
        status: "ACTIVE",
        lastSyncAt: new Date(),
      },
    });
    // Bronze holds the data; a schedule would otherwise fill the disk with old downloads.
    if (source.filePath && source.filePath !== fetched.fileName) {
      await unlink(path.join(process.cwd(), "uploads", path.basename(source.filePath))).catch(() => {});
    }

    return {
      success: true,
      sourceId: updated.id,
      bronzeTable: bronze.tableName,
      rowsCount: bronze.totalRows,
      newRows: bronze.rows,
      rejectedRows: bronze.rejectedRows,
      columnsCount: bronze.columns.length,
      quality: bronze.quality ?? null,
      silverPromotion,
      silverError,
      lastSyncAt: updated.lastSyncAt,
    };
  } catch (err) {
    await prisma.dataSource.update({ where: { id: source.id }, data: { status: "ERROR" } });
    throw err;
  }
}
