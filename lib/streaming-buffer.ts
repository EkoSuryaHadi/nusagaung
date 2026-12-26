import crypto from "crypto";
import fs from "fs";
import { appendFile, mkdir, readFile, readdir, rename, unlink } from "fs/promises";
import path from "path";
import { queryDuckDB } from "./duckdb";
import { broadcastStreamEvent } from "./stream-bus";
import { storeStreamEvents } from "./stream-store";

export interface StreamEvent {
  event: string;
  source: string;
  payload: Record<string, any>;
  timestamp?: string;
  [key: string]: any;
}

export interface StreamBufferStatus {
  queueLength: number;
  totalIngested: number;
  totalFlushed: number;
  flushIntervalMs: number;
  maxRecords: number;
  lastFlushTime: string | null;
  lastS3Path: string | null;
  /** Why the last flush failed; its events are still waiting */
  lastError: string | null;
}

interface FlushResult {
  flushedCount: number;
  s3Path?: string;
}

// In-memory buffer & state
let streamQueue: StreamEvent[] = [];
let totalIngested = 0;
let totalFlushed = 0;
let lastFlushTime: string | null = null;
let lastS3Path: string | null = null;
let autoFlushTimer: NodeJS.Timeout | null = null;
let activeFlush: Promise<FlushResult> | null = null;
/** Journal files whose events are not all in the lakehouse yet */
let pendingJournals: string[] = [];
let lastError: string | null = null;

const getFlushInterval = () => parseInt(process.env.STREAM_FLUSH_INTERVAL_MS || "5000", 10);
const getMaxRecords = () => parseInt(process.env.STREAM_FLUSH_MAX_RECORDS || "5000", 10);
/** Hard cap on in-memory events (default 10x flush threshold) so a failing flush cannot exhaust RAM. */
const getMaxQueue = () => parseInt(process.env.STREAM_MAX_QUEUE || String(getMaxRecords() * 10), 10);

const isTest = () => process.env.NODE_ENV === "test";
const journalDir = () => path.resolve(process.env.STREAM_JOURNAL_DIR || "./data/stream_journal");
const currentJournal = () => path.join(journalDir(), "current.ndjson");

/** An event is confirmed to its sender only after this, so a crash before the flush loses nothing. */
async function writeJournal(event: StreamEvent): Promise<void> {
  if (isTest()) return;
  const line = JSON.stringify(event) + "\n";
  try {
    await appendFile(currentJournal(), line);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    await mkdir(journalDir(), { recursive: true });
    await appendFile(currentJournal(), line);
  }
}

/** Sets the current journal aside so it can be deleted once its events are stored. */
async function rotateJournal(): Promise<void> {
  if (isTest()) return;
  const aside = path.join(journalDir(), `batch_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.ndjson`);
  try {
    await rename(currentJournal(), aside);
    pendingJournals.push(aside);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

/** Puts events that were still waiting when the app stopped back in the queue. */
export async function recoverStreamJournal(): Promise<number> {
  await rotateJournal();
  const files = (await readdir(journalDir()).catch(() => [] as string[])).filter((f) => /^batch_.*\.ndjson$/.test(f));
  const recovered: StreamEvent[] = [];
  for (const file of files) {
    const full = path.join(journalDir(), file);
    for (const line of (await readFile(full, "utf-8")).split("\n")) {
      if (!line) continue;
      try {
        recovered.push(JSON.parse(line));
      } catch {
        // The app stopped while writing this line, before the sender got a confirmation.
      }
    }
    if (!pendingJournals.includes(full)) pendingJournals.push(full);
  }
  streamQueue.unshift(...recovered);
  if (recovered.length > 0) console.log(`[StreamBuffer] Recovered ${recovered.length} events.`);
  initStreamBufferScheduler();
  return recovered.length;
}

export class StreamBackpressureError extends Error {
  constructor() {
    super("Stream buffer is full; retry later.");
    this.name = "StreamBackpressureError";
  }
}

/**
 * Start background automatic periodic micro-batch flush
 */
export function initStreamBufferScheduler() {
  if (autoFlushTimer || process.env.NODE_ENV === "test") return;

  const interval = getFlushInterval();
  autoFlushTimer = setInterval(async () => {
    if (streamQueue.length > 0) {
      try {
        await flushStreamBuffer();
      } catch (err) {
        console.error("[StreamBuffer] Error during periodic flush:", err);
      }
    }
  }, interval);

  if (autoFlushTimer.unref) {
    autoFlushTimer.unref();
  }
}

/**
 * Ingest a single streaming event into the buffer
 */
export async function ingestStreamEvent(event: StreamEvent): Promise<{
  buffered: number;
  flushed: boolean;
  s3Path?: string;
}> {
  if (streamQueue.length >= getMaxQueue()) {
    throw new StreamBackpressureError();
  }

  const normalizedEvent: StreamEvent = {
    ...event,
    timestamp: event.timestamp || new Date().toISOString(),
    _event_id: crypto.randomUUID(),
  };

  await writeJournal(normalizedEvent);
  streamQueue.push(normalizedEvent);
  totalIngested++;

  // Broadcast event in real-time across stream bus
  try {
    broadcastStreamEvent("stream-ingest", normalizedEvent);
  } catch {}

  // Auto-init timer if in server runtime
  if (!autoFlushTimer && process.env.NODE_ENV !== "test") {
    initStreamBufferScheduler();
  }

  // Trigger flush immediately if max threshold reached
  if (streamQueue.length >= getMaxRecords()) {
    try {
      const { s3Path } = await flushStreamBuffer();
      return { buffered: streamQueue.length, flushed: true, s3Path };
    } catch (err) {
      // The event itself is accepted: it is in the journal and waits for the next flush.
      console.error("[StreamBuffer] Flush failed, will retry:", err);
    }
  }

  return {
    buffered: streamQueue.length,
    flushed: false,
  };
}

/** Storage partition for a tenant ("system" for untagged events). */
function tenantPartition(tenantId: unknown): string {
  return typeof tenantId === "number" && Number.isInteger(tenantId) && tenantId > 0
    ? `tenant_${tenantId}`
    : "system";
}

/**
 * Stores all buffered events: first in Bronze tables, where the rest of the app can use them,
 * then as Parquet files for the archive. When Bronze cannot be reached the events go back in
 * the queue and the next flush tries again; nothing is counted as flushed until it is stored.
 */
export function flushStreamBuffer(): Promise<FlushResult> {
  activeFlush ??= flushOnce().finally(() => {
    activeFlush = null;
  });
  return activeFlush;
}

async function flushOnce(): Promise<FlushResult> {
  if (streamQueue.length === 0) return { flushedCount: 0 };

  await rotateJournal();
  const journals = pendingJournals;
  pendingJournals = [];
  const batch = streamQueue.splice(0, streamQueue.length);
  if (!isTest()) {
    try {
      await storeStreamEvents(batch);
    } catch (err) {
      streamQueue.unshift(...batch);
      pendingJournals.unshift(...journals);
      lastError = err instanceof Error ? err.message : String(err);
      throw err;
    }
    for (const file of journals) await unlink(file).catch(() => {});
  }
  lastError = null;
  const count = batch.length;
  totalFlushed += count;
  lastFlushTime = new Date().toISOString();
  const s3Path = await archiveAsParquet(batch);
  return { flushedCount: count, s3Path };
}

/** Best effort: the events are already safe in Bronze. One file per tenant, never shared. */
async function archiveAsParquet(batch: StreamEvent[]): Promise<string> {
  const timestamp = Date.now();
  const bucket = process.env.MINIO_BUCKET_BRONZE || "gaungnusa-bronze";

  const groups = new Map<string, StreamEvent[]>();
  for (const ev of batch) {
    const key = tenantPartition(ev.tenantId);
    const list = groups.get(key);
    if (list) list.push(ev);
    else groups.set(key, [ev]);
  }

  let lastUri = "";
  try {
    const tempDir = path.resolve(process.env.DUCKDB_TEMP_DIR || "./data/duckdb_temp");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    for (const [partition, events] of groups) {
      const fileName = `stream_batch_${timestamp}_${Math.random().toString(36).substring(2, 7)}.parquet`;
      const s3Uri = `s3://${bucket}/streaming/${partition}/${fileName}`;
      lastUri = s3Uri;

      // Write batch to a temporary JSON file for DuckDB ingestion
      const tempJsonPath = path.join(tempDir, `batch_${timestamp}_${partition}.json`);
      fs.writeFileSync(tempJsonPath, JSON.stringify(events), "utf-8");
      const normalizedJsonPath = tempJsonPath.replace(/\\/g, "/");

      if (process.env.NODE_ENV !== "test") {
        try {
          const copySql = `COPY (SELECT * FROM read_json_auto('${normalizedJsonPath}')) TO '${s3Uri}' (FORMAT PARQUET, COMPRESSION 'SNAPPY');`;
          await queryDuckDB(copySql, 15000);
          lastS3Path = s3Uri;
          console.log(`[StreamBuffer] Flushed ${events.length} events (${partition}) to MinIO: ${s3Uri}`);
        } catch (s3Err: any) {
          // Fallback to local parquet directory if MinIO S3 is not reachable
          console.warn(`[StreamBuffer] S3 flush failed (${s3Err.message}). Writing to local bronze fallback.`);
          const localBronzeDir = path.resolve("./data/bronze/streaming", partition);
          if (!fs.existsSync(localBronzeDir)) {
            fs.mkdirSync(localBronzeDir, { recursive: true });
          }
          const localParquetPath = path.join(localBronzeDir, fileName).replace(/\\/g, "/");
          const fallbackSql = `COPY (SELECT * FROM read_json_auto('${normalizedJsonPath}')) TO '${localParquetPath}' (FORMAT PARQUET, COMPRESSION 'SNAPPY');`;
          await queryDuckDB(fallbackSql, 15000);
          lastS3Path = localParquetPath;
        }
      } else {
        // In test mode, record path without network calls
        lastS3Path = s3Uri;
      }

      // Clean up temporary JSON file
      try {
        if (fs.existsSync(tempJsonPath)) {
          fs.unlinkSync(tempJsonPath);
        }
      } catch {}
    }

    // Non-blocking quality check on flushed IoT/stream batch (per tenant, tagged for fan-out)
    if (process.env.NODE_ENV !== "test") {
      for (const events of groups.values()) {
        const tenantTag = typeof events[0]?.tenantId === "number" ? events[0].tenantId : undefined;
        void (async () => {
          try {
            const { computeQualityReportFromRows } = await import("@/lib/data-quality");
            const flattened = events.slice(0, 500).map((ev) => ({
              event: ev.event,
              source: ev.source,
              timestamp: ev.timestamp,
              ...(ev.payload && typeof ev.payload === "object" ? ev.payload : {}),
            }));
            const colNames = Array.from(new Set(flattened.flatMap((r) => Object.keys(r))));
            const cols = colNames.map((name) => ({ name, type: "text" }));
            const report = computeQualityReportFromRows(cols, flattened, events.length);
            broadcastStreamEvent("stream-quality", {
              tenantId: tenantTag,
              batchSize: events.length,
              score: report.score,
              status: report.status,
              domain: report.domain,
              dirtyRowsEstimate: report.dirtyRowsEstimate,
              issuesCount: report.issues.length,
              profiledAt: report.profiledAt,
            });
          } catch (qErr) {
            console.warn("[StreamBuffer] Post-flush quality profiling skipped:", qErr);
          }
        })();
      }
    }

    return lastS3Path || lastUri;
  } catch (err: any) {
    console.error("[StreamBuffer] Parquet archive skipped:", err);
    return lastUri;
  }
}

/**
 * Get current buffer telemetry and status
 */
export function getStreamBufferStatus(): StreamBufferStatus {
  return {
    queueLength: streamQueue.length,
    totalIngested,
    totalFlushed,
    flushIntervalMs: getFlushInterval(),
    maxRecords: getMaxRecords(),
    lastFlushTime,
    lastS3Path,
    lastError,
  };
}

/**
 * Clear the streaming buffer (used in tests or manual reset)
 */
export function clearStreamBuffer(): void {
  streamQueue = [];
  totalIngested = 0;
  totalFlushed = 0;
  lastFlushTime = null;
  lastS3Path = null;
  pendingJournals = [];
  lastError = null;
}
