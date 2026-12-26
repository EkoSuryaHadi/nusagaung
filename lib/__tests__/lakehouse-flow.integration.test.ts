// @vitest-environment node
/**
 * The whole path of the data against a real PostgreSQL and the real Python loader.
 * Runs only when TEST_DATABASE_URL points to a disposable, migrated database.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Client } from "pg";

const url = process.env.TEST_DATABASE_URL;
const state = vi.hoisted(() => {
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.SESSION_SECRET ||= "integration-test-secret-0123456789abcdef";
  return { session: null as null | Record<string, unknown>, work: "" };
});
vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));

import { createApiKey } from "@/lib/api-keys";
import { disableBiAccess, enableBiAccess, refreshBiViews } from "@/lib/bi-access";
import { ingestToBronze } from "@/lib/bronze-ingest";
import { findRunnablePipeline, startPipelineRun } from "@/lib/pipeline-runner";
import { prisma } from "@/lib/prisma";
import { schedulerTick } from "@/lib/scheduler";
import { promoteBronzeToSilver } from "@/lib/silver-promoter";
import { encryptDbSecret, syncSource } from "@/lib/source-sync";
import * as store from "@/lib/stream-store";
import { clearStreamBuffer, flushStreamBuffer, getStreamBufferStatus, ingestStreamEvent, recoverStreamJournal } from "@/lib/streaming-buffer";

const sql = <T = Record<string, unknown>>(text: string, ...params: unknown[]) =>
  prisma.$queryRawUnsafe(text, ...params) as Promise<T[]>;
const one = async (text: string, ...params: unknown[]) => Number((await sql<{ n: number }>(text, ...params))[0].n);

describe.skipIf(!url)("data path on a real database", () => {
  let tenantId: number;
  let otherTenant: number;
  let userId: number;
  const files: string[] = [];

  const writeFile = (content: string | Buffer, name = `it_${Date.now()}_${Math.random().toString(36).slice(2)}.csv`) => {
    const full = path.join(process.cwd(), "uploads", name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    files.push(full);
    return name;
  };
  const load = (content: string | Buffer, table: string, options = {}) =>
    ingestToBronze(writeFile(content), 1, 1, table, tenantId, options);

  beforeAll(async () => {
    // Tables of an earlier run belong to another tenant, which would block the names used here.
    await prisma.dataLineage.deleteMany();
    await prisma.lakehouseTable.deleteMany();
    const stamp = Date.now();
    tenantId = (await prisma.tenant.create({ data: { name: "IT", slug: `it-${stamp}` } })).id;
    otherTenant = (await prisma.tenant.create({ data: { name: "IT2", slug: `it2-${stamp}` } })).id;
    userId = (await prisma.user.create({ data: { email: `it-${stamp}@example.test`, name: "IT", password: "x", tenantId } })).id;
    state.work = fs.mkdtempSync(path.join(os.tmpdir(), "gaung-it-"));
  });
  beforeEach(async () => {
    state.session = null;
    const mine = { tenantId: { in: [tenantId, otherTenant] } };
    const names = (await prisma.lakehouseTable.findMany({ where: mine, select: { tableName: true } })).map((t) => t.tableName);
    await prisma.dataLineage.deleteMany({ where: { OR: [{ sourceTable: { in: names } }, { targetTable: { in: names } }] } });
    await prisma.lakehouseTable.deleteMany({ where: mine });
  });
  afterAll(async () => {
    for (const file of files) fs.rmSync(file, { force: true });
    fs.rmSync(state.work, { recursive: true, force: true });
    await disableBiAccess(tenantId);
    await disableBiAccess(otherTenant);
  });

  describe("files to Bronze", () => {
    it("keeps codes and long numbers exactly as written, and sets odd rows aside", async () => {
      const res = await load(
        'Kode,NIK,Nilai,Kota\n007,3201234567890123,12.50,"Bandung, Jabar"\n008,,1,A,B,C\n009,1,2\n',
        "it_raw_exact"
      );
      expect(res).toMatchObject({ success: true, rows: 2, rejectedRows: 1, totalRows: 2 });
      expect(await sql(`SELECT "Kode","NIK","Nilai","Kota" FROM bronze.it_raw_exact ORDER BY "Kode"`)).toEqual([
        { Kode: "007", NIK: "3201234567890123", Nilai: "12.50", Kota: "Bandung, Jabar" },
        { Kode: "009", NIK: "1", Nilai: "2", Kota: null },
      ]);
      const [bad] = await sql<any>(`SELECT * FROM silver._quarantine_rows WHERE source_table = 'it_raw_exact'`);
      expect(bad.quarantine_reason).toContain("baris 3");
      expect(bad.raw_payload._kelebihan).toEqual(["B", "C"]);
    });

    it("reads special characters, other separators and Windows encoding", async () => {
      expect((await load("Nama;Catatan\nA\\B;\"baris 1\nbaris\t2\"\n", "it_raw_special")).rows).toBe(1);
      expect(await sql(`SELECT "Nama","Catatan" FROM bronze.it_raw_special`)).toEqual([{ Nama: "A\\B", Catatan: "baris 1\nbaris\t2" }]);
      const filler = "biasa,1\n".repeat(3000);
      const latin = Buffer.concat([Buffer.from("Nama,Nilai\n" + filler), Buffer.from([0x43, 0x61, 0x66, 0xe9]), Buffer.from(",2\n")]);
      expect((await load(latin, "it_raw_latin")).rows).toBe(3001);
      expect(await one(`SELECT COUNT(*)::int n FROM bronze.it_raw_latin WHERE "Nama" = 'Café'`)).toBe(1);
    });

    it("leaves the old table alone when a new file cannot be read", async () => {
      await load("a,b\n1,2\n", "it_raw_keep");
      const bad = writeFile("not a workbook", `it_${Date.now()}.xlsx`);
      expect((await ingestToBronze(bad, 1, 1, "it_raw_keep", tenantId)).success).toBe(false);
      expect(await one("SELECT COUNT(*)::int n FROM bronze.it_raw_keep")).toBe(1);
    });
  });

  describe("Bronze to Silver", () => {
    it("moves every row of a table past the old 100,000 limit, and repeats without duplicates", async () => {
      const total = 120_000;
      const lines = Array.from({ length: total }, (_, i) =>
        i === 119_000 ? `${i},abc,2025-01-02` : i === 119_500 ? "5,5,2025-01-02" : `${i},${i % 100},2025-01-02`
      );
      await load("ID,Harga,Tanggal\n" + lines.join("\n") + "\n", "it_raw_big");
      for (let round = 0; round < 2; round++) {
        const res = await promoteBronzeToSilver("it_raw_big", { tenantId });
        expect(res).toMatchObject({ promoted: true, totalRows: total, cleanRowsCount: total - 2, quarantinedRowsCount: 2 });
        expect(await one(`SELECT COUNT(*)::int n FROM silver."${res.targetTable}"`)).toBe(total - 2);
        expect(await one(`SELECT COUNT(*)::int n FROM silver._quarantine_rows WHERE source_table = 'it_raw_big'`)).toBe(2);
      }
    }, 120_000);

    it("changes nothing in a dry run", async () => {
      await load("ID,Harga\n1,10\n", "it_raw_dry");
      const { targetTable } = await promoteBronzeToSilver("it_raw_dry", { tenantId });
      await load("ID,Harga\n1,10\n2,20\n2,20\n", "it_raw_dry");
      const res = await promoteBronzeToSilver("it_raw_dry", { tenantId, dryRun: true });
      expect(res).toMatchObject({ promoted: false, cleanRowsCount: 2, quarantinedRowsCount: 1 });
      expect(await one(`SELECT COUNT(*)::int n FROM silver."${targetTable}"`)).toBe(1);
      expect(await one(`SELECT COUNT(*)::int n FROM silver._quarantine_rows WHERE source_table = 'it_raw_dry'`)).toBe(0);
    });
  });

  describe("database sync", () => {
    const remote = new URL(url || "postgresql://x@localhost/x");
    let sourceId: number;
    const config = async () => JSON.parse((await prisma.dataSource.findUniqueOrThrow({ where: { id: sourceId } })).config);

    beforeEach(async () => {
      await prisma.$executeRawUnsafe("CREATE SCHEMA IF NOT EXISTS it_remote");
      await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS it_remote.orders");
      await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS bronze.bronze_db_it_orders");
      await prisma.$executeRawUnsafe("CREATE TABLE it_remote.orders (id int, status text, updated_at timestamptz)");
      await prisma.$executeRawUnsafe(
        "INSERT INTO it_remote.orders SELECT i, 'baru', '2025-01-01'::timestamptz + i * interval '1 second' + interval '0.123456 second' FROM generate_series(1, 12000) i"
      );
      sourceId = (
        await prisma.dataSource.create({
          data: {
            userId, tenantId, name: "it orders", type: "DATABASE",
            config: JSON.stringify({
              dbType: "postgresql", host: remote.hostname, port: remote.port || 5432, database: remote.pathname.slice(1),
              user: decodeURIComponent(remote.username), encryptedPassword: encryptDbSecret(decodeURIComponent(remote.password)),
              schema: "it_remote", table: "orders", bronzeTable: "bronze_db_it_orders",
              syncMode: "incremental", cursorColumn: "updated_at", primaryKey: ["id"], autoPromoteToSilver: true,
            }),
          },
        })
      ).id;
    });

    it("reads the whole table once, then only what changed, and keeps the latest version in Silver", async () => {
      const first = await syncSource(sourceId);
      expect(first).toMatchObject({ rowsCount: 12000, newRows: 12000, silverError: undefined });
      await prisma.$executeRawUnsafe("UPDATE it_remote.orders SET status = 'selesai', updated_at = '2026-01-01' WHERE id = 7");
      await prisma.$executeRawUnsafe("INSERT INTO it_remote.orders VALUES (12001, 'baru', '2026-01-02')");

      const second = await syncSource(sourceId);
      expect(second.newRows).toBe(3); // the last known row, the change and the new one
      expect(second.silverPromotion).toMatchObject({ totalRows: 12002, cleanRowsCount: 12001, supersededRowsCount: 1 });
      const silver = second.silverPromotion!.targetTable;
      expect(await sql(`SELECT status FROM silver."${silver}" WHERE id::int = 7`)).toEqual([{ status: "selesai" }]);
      expect((await syncSource(sourceId)).rowsCount).toBe(12002);
    });

    it("does not move its position or lose data when a sync fails", async () => {
      await syncSource(sourceId);
      const { lastCursor } = await config();
      expect(lastCursor).toMatch(/\.\d{6}/); // microseconds survive
      await prisma.$executeRawUnsafe("ALTER TABLE it_remote.orders RENAME COLUMN updated_at TO changed_at");
      await expect(syncSource(sourceId)).rejects.toThrow();
      expect((await config()).lastCursor).toBe(lastCursor);
      expect(await one("SELECT COUNT(*)::int n FROM bronze.bronze_db_it_orders")).toBe(12000);
    });

    it("keeps the previous data when the source suddenly returns nothing", async () => {
      await prisma.dataSource.update({ where: { id: sourceId }, data: { config: JSON.stringify({ ...(await config()), syncMode: "full" }) } });
      await syncSource(sourceId);
      await prisma.$executeRawUnsafe("TRUNCATE it_remote.orders");
      await expect(syncSource(sourceId)).rejects.toThrow(/tetap dipertahankan/);
      expect(await one("SELECT COUNT(*)::int n FROM bronze.bronze_db_it_orders")).toBe(12000);
    });

    it("runs on schedule once, retries a failure and reports it", async () => {
      await prisma.dataSource.updateMany({ where: { id: { not: sourceId } }, data: { status: "ARCHIVED" } });
      await prisma.dataSource.update({ where: { id: sourceId }, data: { config: JSON.stringify({ ...(await config()), syncCron: "0 * * * *" }) } });
      const where = { kind_refId: { kind: "SOURCE", refId: sourceId } };
      expect(await schedulerTick(new Date("2030-01-01T00:10:00Z"))).toHaveLength(0);
      expect((await prisma.scheduleState.findUniqueOrThrow({ where })).nextRunAt.toISOString()).toBe("2030-01-01T01:00:00.000Z");

      const due = new Date("2030-01-01T05:20:00Z");
      const both = (await Promise.all([schedulerTick(due), schedulerTick(due)])).flat();
      expect(both).toHaveLength(1);
      await Promise.all(both);
      expect(await prisma.scheduleState.findUniqueOrThrow({ where })).toMatchObject({
        lastStatus: "SUCCESS", nextRunAt: new Date("2030-01-01T06:00:00Z"),
      });

      await prisma.$executeRawUnsafe("DROP TABLE it_remote.orders");
      await Promise.all(await schedulerTick(new Date("2030-01-01T06:00:00Z")));
      expect(await prisma.scheduleState.findUniqueOrThrow({ where })).toMatchObject({ lastStatus: "RETRYING", attempts: 1 });
    });
  });

  describe("pipelines", () => {
    const build = async (steps: { type: string; config: object; outputLayer?: string; outputTable?: string }[], filePath: string) => {
      const source = await prisma.dataSource.create({ data: { userId, tenantId, name: "f", type: "CSV", filePath } });
      const { id } = await prisma.pipeline.create({
        data: {
          userId, tenantId, name: "p", sourceId: source.id,
          steps: { create: steps.map((s, order) => ({ ...s, order, config: JSON.stringify(s.config) })) },
        },
      });
      return (await findRunnablePipeline({ id }))!;
    };

    it("publishes the result, and publishes nothing when a step fails", async () => {
      const file = writeFile("kota,total harga,catatan total\nA,10,lunas\nB,20,belum\n");
      const output = { type: "OUTPUT", config: {}, outputLayer: "SILVER", outputTable: "it_out" };
      const good = await build([{ type: "SOURCE", config: {} }, output], file);
      expect((await (await startPipelineRun(good, tenantId)).finished).status).toBe("SUCCESS");
      // A text column whose name merely contains "total" keeps its text.
      expect(await sql(`SELECT "catatan_total" t FROM silver.it_out ORDER BY kota`)).toEqual([{ t: "lunas" }, { t: "belum" }]);

      const bad = await build([{ type: "SOURCE", config: {} }, { type: "NOT_A_STEP", config: {} }, { ...output, outputTable: "it_out_bad" }], file);
      const run = await (await startPipelineRun(bad, tenantId)).finished;
      expect(run.status).toBe("FAILED");
      expect(await one("SELECT COUNT(*)::int n FROM information_schema.tables WHERE table_name = 'it_out_bad'")).toBe(0);
    }, 60_000);
  });

  describe("stream", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("STREAM_JOURNAL_DIR", path.join(state.work, `journal-${Math.random()}`));
      vi.stubEnv("DUCKDB_PATH", path.join(state.work, "stream.duckdb"));
      vi.stubEnv("DUCKDB_TEMP_DIR", path.join(state.work, "tmp"));
      vi.stubEnv("STREAM_FLUSH_INTERVAL_MS", "3600000");
      clearStreamBuffer();
      return () => {
        clearStreamBuffer();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
      };
    });
    const send = (payload: Record<string, unknown>) => ingestStreamEvent({ event: "baca", source: "Mesin 1", tenantId, payload });

    it("lands in a catalogued Bronze table that can be cleaned", async () => {
      await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS bronze.stream_mesin_1");
      await send({ suhu: 30, device_id: "M1" });
      await send({ suhu: 31, device_id: "M1", rpm: 900, note: "a\0b" });
      await flushStreamBuffer();
      expect(await prisma.lakehouseTable.findFirst({ where: { tenantId, tableName: "stream_mesin_1" } })).toMatchObject({ rowsCount: 2 });
      expect((await promoteBronzeToSilver("stream_mesin_1", { tenantId })).promoted).toBe(true);
    }, 60_000);

    it("keeps events when the database is down, and finds them again after a crash", async () => {
      await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS bronze.stream_mesin_1");
      const down = vi.spyOn(store, "storeStreamEvents").mockRejectedValue(new Error("down"));
      await send({ suhu: 1 });
      await expect(flushStreamBuffer()).rejects.toThrow("down");
      expect(getStreamBufferStatus()).toMatchObject({ queueLength: 1, totalFlushed: 0, lastError: "down" });
      await send({ suhu: 2 });
      clearStreamBuffer(); // the process dies: memory is gone, the journal stays
      down.mockRestore();
      expect(await recoverStreamJournal()).toBe(2);
      expect((await flushStreamBuffer()).flushedCount).toBe(2);
      expect(await one("SELECT COUNT(*)::int n FROM bronze.stream_mesin_1")).toBe(2);
      expect(await recoverStreamJournal()).toBe(0);
    }, 60_000);
  });

  describe("open table format", () => {
    it("publishes each version of a Silver table as Parquet that others can read", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("LAKE_STORAGE", "ducklake");
      vi.stubEnv("LAKE_DATA_PATH", path.join(state.work, "lake") + "/");
      vi.stubEnv("DUCKDB_PATH", path.join(state.work, "lake.duckdb"));
      vi.stubEnv("DUCKDB_TEMP_DIR", path.join(state.work, "tmp"));
      const globals = globalThis as Record<string, unknown>;
      Object.assign(globals, { dbInstance: null, initPromise: null, isInitialized: false });
      try {
        await prisma.$executeRawUnsafe("DROP SCHEMA IF EXISTS ducklake CASCADE");
        const { promoteBronzeToSilver: promote } = await import("@/lib/silver-promoter");
        const { queryDuckDB } = await import("@/lib/duckdb");
        const { cleanLake } = await import("@/lib/lake");
        await load("ID,Harga\n1,10\n2,20\n", "it_raw_lake");
        const { targetTable } = await promote("it_raw_lake", { tenantId });
        await load("ID,Harga\n1,10\n2,20\n3,30\n", "it_raw_lake");
        await promote("it_raw_lake", { tenantId });
        const count = async (at = "") => Number((await queryDuckDB(`SELECT COUNT(*) n FROM gaung_lake.silver."${targetTable}" ${at}`))[0].n);
        expect(await count()).toBe(3);
        const versions = await queryDuckDB(`SELECT snapshot_id FROM ducklake_snapshots('gaung_lake') ORDER BY 1`);
        expect(await count(`AT (VERSION => ${versions.at(-2)!.snapshot_id})`)).toBe(2);
        const parquet = fs.readdirSync(path.join(state.work, "lake"), { recursive: true }).filter((f) => String(f).endsWith(".parquet"));
        expect(parquet.length).toBeGreaterThan(0);
        await cleanLake();
        expect(await count()).toBe(3);
      } finally {
        vi.unstubAllEnvs();
      }
    }, 60_000);
  });

  describe("reading the data elsewhere", () => {
    const connect = async (user: string, password: string) => {
      const u = new URL(url!);
      const client = new Client({ host: u.hostname, port: Number(u.port || 5432), database: u.pathname.slice(1), user, password });
      await client.connect();
      return client;
    };

    it("gives BI tools this tenant's tables only, read-only and with PII masked", async () => {
      await load("nama,email,nilai\nBudi,budi@example.test,5\n", "it_raw_bi");
      const { targetTable } = await promoteBronzeToSilver("it_raw_bi", { tenantId });
      await prisma.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS silver.it_secret_other (x int)");
      await prisma.lakehouseTable.create({ data: { layer: "SILVER", tableName: "it_secret_other", displayName: "x", schema: "[]", tenantId: otherTenant } });

      const access = await enableBiAccess(tenantId);
      expect(access.views).toEqual([targetTable]);
      const bi = await connect(access.user, access.password);
      try {
        expect((await bi.query(`SELECT nama, email FROM ${targetTable}`)).rows).toEqual([{ nama: "Budi", email: "b***@example.test" }]);
        await expect(bi.query(`SELECT * FROM silver.${targetTable}`)).rejects.toThrow(/permission denied/);
        await expect(bi.query("SELECT * FROM silver.it_secret_other")).rejects.toThrow(/permission denied/);
        await expect(bi.query('SELECT * FROM public."User"')).rejects.toThrow(/permission denied/);
        await bi.query("SET default_transaction_read_only = off");
        await expect(bi.query(`DELETE FROM ${targetTable}`)).rejects.toThrow(/permission denied/);

        // A new version of the table shows up without any action from the user.
        await load("nama,email,nilai\nBudi,b@example.test,5\nSiti,s@example.test,6\n", "it_raw_bi");
        await promoteBronzeToSilver("it_raw_bi", { tenantId });
        expect((await bi.query(`SELECT COUNT(*)::int n FROM ${targetTable}`)).rows[0].n).toBe(2);
      } finally {
        await bi.end();
      }
      await refreshBiViews(tenantId);
      await disableBiAccess(tenantId);
      await expect(connect(access.user, access.password)).rejects.toThrow();
    });

    it("streams whole tables to API keys of the same tenant", async () => {
      const { GET } = await import("@/app/api/v1/tables/[layer]/[table]/route");
      const list = await import("@/app/api/v1/tables/route");
      await load("nama,email,nilai\n" + Array.from({ length: 11_000 }, (_, i) => `n${i},u${i}@example.test,${i}`).join("\n") + "\n", "it_raw_api");
      const { targetTable } = await promoteBronzeToSilver("it_raw_api", { tenantId });
      const mine = (await createApiKey(tenantId, userId, "k")).key;
      const theirs = (await createApiKey(otherTenant, userId, "k")).key;
      const call = (key: string, query = "", layer = "silver") =>
        GET(new NextRequest(`http://x/api/v1/tables/${layer}/${targetTable}${query}`, { headers: { "x-api-key": key } }), {
          params: Promise.resolve({ layer, table: targetTable }),
        });

      const rows = await (await call(mine)).json();
      expect(rows).toHaveLength(11_000);
      expect(rows[0].email).toContain("*");
      expect((await (await call(mine, "?format=csv")).text()).trim().split("\n")).toHaveLength(11_001);
      expect((await call(theirs)).status).toBe(404);
      expect((await call("gnk_salah")).status).toBe(401);
      expect((await call(mine, "?format=exe")).status).toBe(400);
      expect((await call(mine, "", "public")).status).toBe(404);
      const { tables } = await (await list.GET(new NextRequest("http://x/api/v1/tables", { headers: { "x-api-key": theirs } }))).json();
      expect(tables).toEqual([]);
    });
  });
});
