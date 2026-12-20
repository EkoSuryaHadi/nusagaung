import duckdb from "duckdb";
import fs from "fs";
import path from "path";

const globalForDuckDB = globalThis as unknown as {
  dbInstance: duckdb.Database | null;
  initPromise: Promise<duckdb.Database> | null;
  isInitialized: boolean;
};

if (!globalForDuckDB.dbInstance) {
  globalForDuckDB.dbInstance = null;
}
if (!globalForDuckDB.initPromise) {
  globalForDuckDB.initPromise = null;
}
if (globalForDuckDB.isInitialized === undefined) {
  globalForDuckDB.isInitialized = false;
}

export function getDuckDB(): Promise<duckdb.Database> {
  if (globalForDuckDB.initPromise) return globalForDuckDB.initPromise;

  globalForDuckDB.initPromise = new Promise((resolve, reject) => {
    try {
      const isTest = process.env.NODE_ENV === "test";
      const dbPath = isTest ? ":memory:" : (process.env.DUCKDB_PATH || "./data/gaungnusa.duckdb");
      const tempDir = process.env.DUCKDB_TEMP_DIR || "./data/duckdb_temp";
      const maxMemory = process.env.DUCKDB_MAX_MEMORY || "4GB";
      const threads = process.env.DUCKDB_THREADS || "4";

      // Ensure directory for persistent db file exists
      if (dbPath !== ":memory:") {
        const dbDir = path.dirname(path.resolve(dbPath));
        if (!fs.existsSync(dbDir)) {
          fs.mkdirSync(dbDir, { recursive: true });
        }
      }

      // Ensure temp directory for out-of-core spill exists
      const resolvedTempDir = path.resolve(tempDir);
      if (!fs.existsSync(resolvedTempDir)) {
        fs.mkdirSync(resolvedTempDir, { recursive: true });
      }

      console.log(`[DuckDB] Initializing instance (Path: ${dbPath}, Max Memory: ${maxMemory}, TempDir: ${tempDir})...`);
      const db = new duckdb.Database(dbPath);
      globalForDuckDB.dbInstance = db;

      // Apply 10GB+ Scale & Out-of-Core Spill Optimizations
      const normTempDir = resolvedTempDir.replace(/\\/g, "/");
      const configSql = `
        SET temp_directory = '${normTempDir}';
        SET max_memory = '${maxMemory}';
        SET threads = ${threads};
        SET preserve_insertion_order = false;
      `;

      db.all(configSql, (configErr) => {
        if (configErr) {
          console.warn("[DuckDB] Warning: Error applying performance pragmas:", configErr.message);
        } else {
          console.log("[DuckDB] Applied persistent disk-backed & spill configuration successfully.");
        }

        // If in test environment or DATABASE_URL not set, complete initialization without external network attachments
        const dbUrl = process.env.DATABASE_URL;
        if (isTest || !dbUrl) {
          globalForDuckDB.isInitialized = true;
          return resolve(db);
        }

        // Step 1: MinIO S3 Extension setup
        const minioEndpoint = process.env.MINIO_ENDPOINT || "localhost";
        const minioPort = process.env.MINIO_PORT || "9000";
        const minioAccessKey = process.env.MINIO_ACCESS_KEY || "minioadmin";
        const minioSecretKey = process.env.MINIO_SECRET_KEY || "minioadmin";
        const minioUseSSL = process.env.MINIO_USE_SSL === "true";
        const endpointWithPort = `${minioEndpoint}:${minioPort}`;

        const setupPostgres = () => {
          if (process.env.DUCKDB_SKIP_EXTENSIONS === "true") {
            globalForDuckDB.isInitialized = true;
            return resolve(db);
          }
          db.all("INSTALL postgres; LOAD postgres;", (pgInstallErr) => {
            if (pgInstallErr) {
              console.warn("[DuckDB] postgres extension unavailable (continuing with native Postgres query path).");
              globalForDuckDB.isInitialized = true;
              return resolve(db);
            }

            try {
              const url = new URL(dbUrl);
              const username = decodeURIComponent(url.username);
              const password = decodeURIComponent(url.password);
              const host = url.hostname;
              const port = url.port || "5432";
              const dbname = url.pathname.slice(1).split("?")[0];

              const connectionString = `dbname=${dbname} user=${username} password=${password} host=${host} port=${port}`;
              console.log(`[DuckDB] Attaching PostgreSQL database "${dbname}" at ${host}:${port}...`);

              db.all(`ATTACH '${connectionString}' AS pg (TYPE postgres);`, (attachErr) => {
                if (attachErr) {
                  console.warn("[DuckDB] Warning: Failed to attach PostgreSQL database:", attachErr.message);
                } else {
                  console.log(`[DuckDB] Attached PostgreSQL "${dbname}" as pg catalog successfully.`);
                }
                globalForDuckDB.isInitialized = true;
                resolve(db);
              });
            } catch (parseErr) {
              console.warn("[DuckDB] Warning: Failed to parse DATABASE_URL:", parseErr);
              globalForDuckDB.isInitialized = true;
              resolve(db);
            }
          });
        };

        db.all("INSTALL aws; LOAD aws;", (s3Err) => {
          if (s3Err) {
            console.warn("[DuckDB] Warning: Failed to load aws extension:", s3Err.message);
            setupPostgres();
          } else {
            const secretSql = `
              CREATE SECRET IF NOT EXISTS minio_secret (
                  TYPE S3,
                  KEY_ID '${minioAccessKey}',
                  SECRET '${minioSecretKey}',
                  ENDPOINT '${endpointWithPort}',
                  URL_STYLE 'path',
                  USE_SSL ${minioUseSSL}
              );
            `;

            db.all(secretSql, (secretErr) => {
              if (secretErr) {
                console.warn("[DuckDB] Warning: Failed to configure MinIO S3 secret:", secretErr.message);
              } else {
                console.log("[DuckDB] Successfully configured MinIO S3 Secret.");
              }
              setupPostgres();
            });
          }
        });
      });
    } catch (setupErr) {
      console.error("[DuckDB] Unexpected error during setup:", setupErr);
      globalForDuckDB.initPromise = null;
      reject(setupErr);
    }
  });

  return globalForDuckDB.initPromise;
}

export async function getDuckDBStats(): Promise<{
  dbPath: string;
  tempDir: string;
  maxMemory: string;
  threads: number;
  isInitialized: boolean;
}> {
  await getDuckDB();
  const isTest = process.env.NODE_ENV === "test";
  const dbPath = isTest ? ":memory:" : (process.env.DUCKDB_PATH || "./data/gaungnusa.duckdb");
  const tempDir = process.env.DUCKDB_TEMP_DIR || "./data/duckdb_temp";
  const maxMemory = process.env.DUCKDB_MAX_MEMORY || "4GB";
  const threads = parseInt(process.env.DUCKDB_THREADS || "4", 10);

  return {
    dbPath,
    tempDir,
    maxMemory,
    threads,
    isInitialized: globalForDuckDB.isInitialized,
  };
}

export function queryDuckDB(sql: string, timeoutMs: number = 60000): Promise<any[]> {
  return new Promise(async (resolve, reject) => {
    let timer: NodeJS.Timeout | null = null;
    let isSettled = false;

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (!isSettled) {
          isSettled = true;
          reject(new Error(`[DuckDB] Query timeout exceeded (${timeoutMs}ms) for SQL: "${sql.slice(0, 100)}..."`));
        }
      }, timeoutMs);
    }

    try {
      const db = await getDuckDB();
      db.all(sql, (err, rows) => {
        if (timer) clearTimeout(timer);
        if (isSettled) return;
        isSettled = true;

        if (err) {
          console.error(`[DuckDB] Query error: "${sql}"`, err);
          reject(err);
        } else {
          resolve(rows);
        }
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (!isSettled) {
        isSettled = true;
        reject(e);
      }
    }
  });
}
