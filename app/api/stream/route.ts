import { NextRequest, NextResponse } from "next/server";
import {
  broadcastStreamEvent,
  getStreamTelemetry,
  registerStreamSubscriber,
  isVisibleToTenant,
  tagWithTenant,
} from "@/lib/stream-bus";
import { canMutate } from "@/lib/roles";
import { getSession, verifySessionToken, COOKIE_NAME } from "@/lib/auth";
import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "http";

function extractWsToken(req: IncomingMessage): string | null {
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() === COOKIE_NAME) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  }
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  try {
    const parsedUrl = new URL(req.url || "/", "http://localhost");
    return parsedUrl.searchParams.get("token");
  } catch {
    return null;
  }
}

// Singleton WebSocket server reference
const globalForWS = globalThis as unknown as {
  wss: WebSocketServer | null;
  isWssInitialized: boolean;
};

function ensureWebSocketServer() {
  if (globalForWS.isWssInitialized || process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") return;

  const port = parseInt(process.env.WS_PORT || "3008", 10);
  try {
    const wss = new WebSocketServer({ port });
    wss.on("error", (err: any) => {
      console.warn(`[StreamWS] Server notice on port ${port}: ${err?.message || err}`);
    });
    globalForWS.wss = wss;
    globalForWS.isWssInitialized = true;
    console.log(`[StreamWS] WebSocket Server listening on port ${port}`);

    wss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
      const token = extractWsToken(req);
      const session = token ? await verifySessionToken(token) : null;
      if (!session) {
        ws.close(1008, "Unauthorized");
        return;
      }

      (ws as any).isAlive = true;
      ws.on("pong", () => {
        (ws as any).isAlive = true;
      });

      // Default subscribe to telemetry & alerts
      const unsubs: (() => void)[] = [];

      unsubs.push(
        registerStreamSubscriber("telemetry", (data) => {
          if (ws.readyState === WebSocket.OPEN && isVisibleToTenant(data, session.tenantId)) {
            ws.send(JSON.stringify({ channel: "telemetry", data }));
          }
        })
      );

      unsubs.push(
        registerStreamSubscriber("alerts", (data) => {
          if (ws.readyState === WebSocket.OPEN && isVisibleToTenant(data, session.tenantId)) {
            ws.send(JSON.stringify({ channel: "alerts", data }));
          }
        })
      );

      unsubs.push(
        registerStreamSubscriber("stream-ingest", (data) => {
          if (ws.readyState === WebSocket.OPEN && isVisibleToTenant(data, session.tenantId)) {
            ws.send(JSON.stringify({ channel: "stream-ingest", data }));
          }
        })
      );

      ws.on("message", (msg: any) => {
        try {
          const parsed = JSON.parse(msg.toString());
          if (parsed.type === "subscribe" && parsed.channel) {
            unsubs.push(
              registerStreamSubscriber(parsed.channel, (data) => {
                const inner = parsed.channel === "*" ? (data as { data?: unknown })?.data : data;
                if (ws.readyState === WebSocket.OPEN && isVisibleToTenant(inner, session.tenantId)) {
                  ws.send(JSON.stringify({ channel: parsed.channel, data }));
                }
              })
            );
          } else if (parsed.type === "broadcast" && parsed.channel && parsed.data) {
            // Read-only roles cannot publish; everyone else publishes only into their own tenant.
            if (!canMutate(session.role) || typeof session.tenantId !== "number") return;
            broadcastStreamEvent(parsed.channel, tagWithTenant(parsed.data, session.tenantId));
          }
        } catch (e) {
          // ignore invalid client packets
        }
      });

      ws.on("close", () => {
        unsubs.forEach((unsub) => unsub());
      });

      ws.on("error", (err: any) => {
        console.warn("[StreamWS] Client socket error:", err.message);
      });
    });

    // Heartbeat ping interval
    const interval = setInterval(() => {
      if (!globalForWS.wss) return;
      globalForWS.wss.clients.forEach((ws: WebSocket) => {
        if ((ws as any).isAlive === false) return ws.terminate();
        (ws as any).isAlive = false;
        ws.ping();
      });
    }, 30000);

    wss.on("close", () => {
      clearInterval(interval);
    });

  } catch (err: any) {
    console.warn(`[StreamWS] Could not bind WebSocket Server on port ${port} (${err.message}) - continuing with SSE/HTTP.`);
    globalForWS.isWssInitialized = true;
  }
}

// Auto-initialize ws server if in server runtime
ensureWebSocketServer();

/**
 * GET /api/stream
 * Returns real-time telemetry metrics, or streams SSE if requested
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const isSSE = req.headers.get("accept")?.includes("text/event-stream") || url.searchParams.get("sse") === "true";

  if (!isSSE) {
    const telemetry = getStreamTelemetry();
    return NextResponse.json({
      success: true,
      telemetry,
      wsUrl: process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:3008",
    });
  }

  // Server-Sent Events (SSE) Stream
  const responseStream = new TransformStream();
  const writer = responseStream.writable.getWriter();
  const encoder = new TextEncoder();

  // Send initial connected event
  writer.write(encoder.encode(`event: connected\ndata: ${JSON.stringify({ status: "connected", time: new Date().toISOString() })}\n\n`));

  // Subscribe to all channels
  const unsubTelemetry = registerStreamSubscriber("telemetry", (data) => {
    if (!isVisibleToTenant(data, session.tenantId)) return;
    writer.write(encoder.encode(`event: telemetry\ndata: ${JSON.stringify(data)}\n\n`));
  });

  const unsubAlerts = registerStreamSubscriber("alerts", (data) => {
    if (!isVisibleToTenant(data, session.tenantId)) return;
    writer.write(encoder.encode(`event: alerts\ndata: ${JSON.stringify(data)}\n\n`));
  });

  const unsubIngest = registerStreamSubscriber("stream-ingest", (data) => {
    if (!isVisibleToTenant(data, session.tenantId)) return;
    writer.write(encoder.encode(`event: stream-ingest\ndata: ${JSON.stringify(data)}\n\n`));
  });

  req.signal.addEventListener("abort", () => {
    unsubTelemetry();
    unsubAlerts();
    unsubIngest();
    writer.close();
  });

  return new NextResponse(responseStream.readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

/**
 * POST /api/stream
 * Broadcast an event payload to a channel
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { channel, data } = body;

    if (!channel || typeof channel !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid 'channel' string parameter" },
        { status: 400 }
      );
    }

    broadcastStreamEvent(channel, tagWithTenant(data || {}, session.tenantId));

    return NextResponse.json({
      success: true,
      channel,
      telemetry: getStreamTelemetry(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to broadcast stream event" },
      { status: 500 }
    );
  }
}
