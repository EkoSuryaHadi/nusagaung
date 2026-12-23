import { NextRequest, NextResponse } from "next/server";
import { getSession, type SessionData } from "@/lib/auth";
import { canMutate } from "@/lib/roles";
import { resolveIngestKey } from "@/lib/stream-ingest-keys";
import { checkRateLimitAsync, createRateLimitHeaders } from "@/lib/rate-limit";
import {
  ingestStreamEvent,
  getStreamBufferStatus,
  StreamBackpressureError,
} from "@/lib/streaming-buffer";

const MAX_BODY_BYTES = 256 * 1024; // per request
const MAX_FIELD_LENGTH = 200;
const INGEST_RATE_LIMIT = {
  windowMs: 60 * 1000,
  maxRequests: parseInt(process.env.STREAM_INGEST_RATE_LIMIT || "1200", 10),
};

type Caller =
  | { kind: "key"; tenantId: number }
  | { kind: "session"; session: SessionData }
  | { kind: "none" };

/**
 * This route is public in the middleware (machine clients use X-Ingest-Key), so the
 * tenant and role gates must be re-applied here for session callers.
 */
async function resolveCaller(req: NextRequest, write: boolean): Promise<Caller | NextResponse> {
  // Machine keys are bound to exactly one tenant (see lib/stream-ingest-keys.ts).
  const keyMatch = resolveIngestKey(req.headers.get("x-ingest-key"));
  if (keyMatch) return { kind: "key", tenantId: keyMatch.tenantId };

  const session = await getSession();
  if (!session) return { kind: "none" };
  if (typeof session.tenantId !== "number") {
    return NextResponse.json({ error: "TENANT_REQUIRED" }, { status: 403 });
  }
  if (write && !canMutate(session.role)) {
    return NextResponse.json({ error: "FORBIDDEN", message: "Role Anda read-only." }, { status: 403 });
  }
  return { kind: "session", session };
}

const isAdmin = (s: SessionData) => (s.role || "").toUpperCase() === "ADMIN";

function publicStatus(caller: Exclude<Caller, { kind: "none" }>) {
  const status = getStreamBufferStatus();
  if (caller.kind === "session" && isAdmin(caller.session)) return status;
  return { ...status, lastS3Path: null };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function POST(req: NextRequest) {
  const caller = await resolveCaller(req, true);
  if (caller instanceof NextResponse) return caller;
  if (caller.kind === "none") {
    return NextResponse.json(
      { error: "Unauthorized: valid session or X-Ingest-Key header required." },
      { status: 401 }
    );
  }

  const tenantId = caller.kind === "key" ? caller.tenantId : (caller.session.tenantId as number);
  const identifier = caller.kind === "key" ? `ingest-key:${tenantId}` : `user:${caller.session.userId}`;
  const rate = await checkRateLimitAsync(identifier, "/api/sources/stream-ingest", INGEST_RATE_LIMIT);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too Many Requests", retryAfter: rate.retryAfter },
      { status: 429, headers: createRateLimitHeaders(rate.remaining, rate.resetTime, rate.retryAfter) }
    );
  }

  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }
    if (!isPlainObject(body)) {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const { event, source, payload, timestamp } = body;

    if (!event || typeof event !== "string" || event.length > MAX_FIELD_LENGTH) {
      return NextResponse.json(
        { error: `Missing or invalid 'event' property (non-empty string, max ${MAX_FIELD_LENGTH} chars)` },
        { status: 400 }
      );
    }
    if (source !== undefined && (typeof source !== "string" || source.length > MAX_FIELD_LENGTH)) {
      return NextResponse.json({ error: "Invalid 'source' property" }, { status: 400 });
    }
    if (payload !== undefined && !isPlainObject(payload)) {
      return NextResponse.json({ error: "'payload' must be a JSON object" }, { status: 400 });
    }
    if (timestamp !== undefined && (typeof timestamp !== "string" || Number.isNaN(Date.parse(timestamp)))) {
      return NextResponse.json({ error: "Invalid 'timestamp' property" }, { status: 400 });
    }

    const result = await ingestStreamEvent({
      event,
      source: (source as string | undefined) || "api_stream",
      payload: (payload as Record<string, unknown> | undefined) || {},
      timestamp: (timestamp as string | undefined) || new Date().toISOString(),
      // Always tagged server-side: the tenant of the key or session, never client-supplied.
      tenantId,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Event successfully buffered for streaming ingestion",
        ingestedAt: new Date().toISOString(),
        buffered: result.buffered,
        flushed: result.flushed,
        // Storage locations are only disclosed to administrators.
        s3Path: caller.kind === "session" && isAdmin(caller.session) ? result.s3Path : undefined,
        bufferStatus: publicStatus(caller),
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof StreamBackpressureError) {
      return NextResponse.json(
        { error: "Stream buffer is full. Retry shortly." },
        { status: 503, headers: { "Retry-After": "5" } }
      );
    }
    console.error("[StreamIngest API] Error:", error);
    return NextResponse.json({ error: "Internal server error ingesting stream event" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const caller = await resolveCaller(req, false);
  if (caller instanceof NextResponse) return caller;
  if (caller.kind === "none") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    success: true,
    bufferStatus: publicStatus(caller),
  });
}
