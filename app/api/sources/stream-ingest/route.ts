import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getSession } from "@/lib/auth";
import { ingestStreamEvent, getStreamBufferStatus } from "@/lib/streaming-buffer";

function verifyIngestKey(providedKey: string | null): boolean {
  const expectedKey = process.env.STREAM_INGEST_KEY;
  if (!expectedKey || !providedKey) return false;
  const bufA = Buffer.from(providedKey, "utf8");
  const bufB = Buffer.from(expectedKey, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function isAuthorizedIngestRequest(req: NextRequest): Promise<boolean> {
  if (verifyIngestKey(req.headers.get("x-ingest-key"))) {
    return true;
  }
  const session = await getSession();
  return Boolean(session);
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedIngestRequest(req))) {
    return NextResponse.json(
      { error: "Unauthorized: valid session or X-Ingest-Key header required." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const { event, source, payload, timestamp } = body;

    if (!event || typeof event !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid 'event' property (must be non-empty string)" },
        { status: 400 }
      );
    }

    const result = await ingestStreamEvent({
      event,
      source: source || "api_stream",
      payload: payload || {},
      timestamp: timestamp || new Date().toISOString(),
    });

    const status = getStreamBufferStatus();

    return NextResponse.json(
      {
        success: true,
        message: "Event successfully buffered for streaming ingestion",
        ingestedAt: new Date().toISOString(),
        buffered: result.buffered,
        flushed: result.flushed,
        s3Path: result.s3Path,
        bufferStatus: status,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[StreamIngest API] Error:", error);
    return NextResponse.json(
      { error: "Internal server error ingesting stream event", details: error.message },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedIngestRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const status = getStreamBufferStatus();
  return NextResponse.json({
    success: true,
    bufferStatus: status,
  });
}
