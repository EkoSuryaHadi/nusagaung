import fs from "fs";
import path from "path";
import { queryDuckDB } from "./duckdb";
import { broadcastStreamEvent } from "./stream-bus";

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
}

// In-memory buffer & state
let streamQueue: StreamEvent[] = [];
let totalIngested = 0;
let totalFlushed = 0;
let lastFlushTime: string | null = null;
let lastS3Path: string | null = null;
let autoFlushTimer: NodeJS.Timeout | null = null;

const getFlushInterval = () => parseInt(process.env.STREAM_FLUSH_INTERVAL_MS || "5000", 10);
const getMaxRecords = () => parseInt(process.env.STREAM_FLUSH_MAX_RECORDS || "5000", 10);
/** Hard cap on in-memory events (default 10x flush threshold) so a failing flush cannot exhaust RAM. */
const getMaxQueue = () => parseInt(process.env.STREAM_MAX_QUEUE || String(getMaxRecords() * 10), 10);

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
  };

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
    const flushResult = await flushStreamBuffer();
    return {
      buffered: streamQueue.length,
      flushed: true,
      s3Path: flushResult.s3Path,
    };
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
 * Flush all buffered events into Parquet (MinIO S3 Bronze or local fallback).
 * Events are written to one file per tenant partition (`streaming/tenant_<id>/...`) so
 * tenants never share a file.
 */
export async function flushStreamBuffer(): Promise<{
  flushedCount: number;
  s3Path?: string;
}> {
  if (streamQueue.length === 0) {
    return { flushedCount: 0 };
  }

  // Drain current buffer
  const batch = streamQueue.splice(0, streamQueue.length);
  const count = batch.length;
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

    totalFlushed += count;
    lastFlushTime = new Date().toISOString();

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

    return {
      flushedCount: count,
      s3Path: lastS3Path || lastUri,
    };
  } catch (err: any) {
    console.error("[StreamBuffer] Error flushing batch:", err);
    totalFlushed += count;
    lastFlushTime = new Date().toISOString();
    return {
      flushedCount: count,
      s3Path: lastUri,
    };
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
}
