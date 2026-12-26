import { getDuckDB, queryDuckDB } from "@/lib/duckdb";
import { inTransaction } from "@/lib/pg";

/**
 * Keeps Silver and Gold as an open table format: Parquet files in object storage with a
 * DuckLake catalog in PostgreSQL. Python, DuckDB or Spark can read the data without going
 * through the app's tables, and every publication stays available as a snapshot.
 *
 * Off unless LAKE_STORAGE=ducklake.
 */

export const lakeEnabled = () => process.env.LAKE_STORAGE === "ducklake";

/** Catalog name inside DuckDB; must differ from the name of the DuckDB file. */
const LAKE = "gaung_lake";
const META_SCHEMA = "ducklake";
const KEEP_DAYS = Math.max(1, parseInt(process.env.LAKE_SNAPSHOT_DAYS || "30", 10) || 30);
const TIMEOUT_MS = 30 * 60_000;
const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

let attached: Promise<void> | null = null;

function attachLake(): Promise<void> {
  attached ??= (async () => {
    await getDuckDB();
    const url = new URL(process.env.DATABASE_URL || "");
    const catalog = [
      `dbname=${url.pathname.slice(1)}`,
      `host=${url.hostname}`,
      `port=${url.port || 5432}`,
      `user=${decodeURIComponent(url.username)}`,
      `password=${decodeURIComponent(url.password)}`,
    ].join(" ");
    const dataPath = process.env.LAKE_DATA_PATH || `s3://${process.env.MINIO_BUCKET_GOLD || "gaungnusa-gold"}/lake/`;
    // DuckLake creates its tables but not the schema that holds them.
    await inTransaction((client) => client.query(`CREATE SCHEMA IF NOT EXISTS ${META_SCHEMA}`));
    await queryDuckDB("INSTALL ducklake; LOAD ducklake;");
    await queryDuckDB(
      `ATTACH ${literal(`ducklake:postgres:${catalog}`)} AS ${LAKE}
       (DATA_PATH ${literal(dataPath)}, META_SCHEMA ${literal(META_SCHEMA)})`
    );
  })().catch((err) => {
    attached = null; // try again next time
    throw err;
  });
  return attached;
}

// DuckDB shares one connection; publications must not overlap on it.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => {});
  return result;
}

/** Copies the current version of a Silver or Gold table to the lake as a new snapshot. */
export async function publishToLake(layer: string, table: string): Promise<boolean> {
  const schema = layer.toLowerCase();
  if (!lakeEnabled() || !["silver", "gold"].includes(schema)) return false;
  return inOrder(async () => {
    await attachLake();
    // The attached database remembers tables that have been replaced since.
    await queryDuckDB("CALL pg_clear_cache()");
    await queryDuckDB(`CREATE SCHEMA IF NOT EXISTS ${LAKE}.${schema}`);
    await queryDuckDB(
      `CREATE OR REPLACE TABLE ${LAKE}.${schema}.${ident(table)} AS SELECT * FROM pg.${schema}.${ident(table)}`,
      TIMEOUT_MS
    );
    return true;
  });
}

/** Deletes snapshots past their keep time and the files only they used. */
export async function cleanLake(): Promise<void> {
  if (!lakeEnabled()) return;
  await inOrder(async () => {
    await attachLake();
    await queryDuckDB(
      `CALL ducklake_expire_snapshots('${LAKE}', older_than => now()::TIMESTAMPTZ - INTERVAL ${KEEP_DAYS} DAY)`,
      TIMEOUT_MS
    );
    await queryDuckDB(`CALL ducklake_cleanup_old_files('${LAKE}', cleanup_all => true)`, TIMEOUT_MS);
  });
}
