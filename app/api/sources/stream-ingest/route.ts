import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSession, type SessionData } from "@/lib/auth";
import { canMutate } from "@/lib/roles";
import { checkRateLimit, createRateLimitHeaders } from "@/lib/rate-limit";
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

function verifyIngestKey(providedKey: string | null): boolean {
  const expectedKey = process.env.STREAM_INGEST_KEY;
  if (!expectedKey || !providedKey) return false;
  const bufA = Buffer.from(providedKey, "utf8");
  const bufB = Buffer.from(expectedKey, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

type Caller =
  | { kind: "key" }
  | { kind: "session"; session: SessionData }
  | { kind: "none" };

/**
 * This route is public in the middleware (machine clients use X-Ingest-Key), so the
 * tenant and role gates must be re-applied here for session callers.
 */
async function resolveCaller(req: NextRequest, write: boolean): Promise<Caller | NextResponse> {
  if (verifyIngestKey(req.headers.get("x-ingest-key"))) return { kind: "key" };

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

  const identifier = caller.kind === "key" ? "ingest-key" : `user:${caller.session.userId}`;
  const rate = checkRateLimit(identifier, "/api/sources/stream-ingest", INGEST_RATE_LIMIT);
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
      // Session callers are always tagged with their own tenant (server-side, not client-supplied).
      ...(caller.kind === "session" ? { tenantId: caller.session.tenantId } : {}),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Event successfully buffered for streaming ingestion",
        ingestedAt: new Date().toISOString(),
        buffered: result.buffered,
        flushed: result.flushed,
        s3Path: result.s3Path,
        bufferStatus: getStreamBufferStatus(),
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
    bufferStatus: getStreamBufferStatus(),
  });
}
