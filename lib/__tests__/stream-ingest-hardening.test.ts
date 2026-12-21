// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ session: null as null | Record<string, unknown> }));
vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));

import { POST, GET } from "../../app/api/sources/stream-ingest/route";
import { clearStreamBuffer, getStreamBufferStatus } from "../streaming-buffer";
import { resetStreamBus, registerStreamSubscriber, isVisibleToTenant, tagWithTenant, broadcastStreamEvent } from "../stream-bus";
import { checkRateLimit } from "../rate-limit";

const URL_ = "http://localhost/api/sources/stream-ingest";
const sess = (role: string, tenantId?: number) => ({ id: 5, userId: 5, role, tenantId, name: "t", email: "t@x.y" });

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

describe("stream-ingest hardening", () => {
  beforeEach(() => {
    state.session = null;
    clearStreamBuffer();
    resetStreamBus();
    process.env.STREAM_INGEST_KEY = "k".repeat(32);
    delete process.env.STREAM_MAX_QUEUE;
  });
  afterEach(() => {
    delete process.env.STREAM_INGEST_KEY;
  });

  it("401 without key or session", async () => {
    expect((await post({ event: "e" })).status).toBe(401);
    expect((await GET(new NextRequest(URL_))).status).toBe(401);
  });

  it("accepts a valid X-Ingest-Key without a session", async () => {
    const res = await post({ event: "e" }, { "x-ingest-key": "k".repeat(32) });
    expect(res.status).toBe(200);
  });

  it("rejects a wrong X-Ingest-Key", async () => {
    expect((await post({ event: "e" }, { "x-ingest-key": "x".repeat(32) })).status).toBe(401);
  });

  it("403 for tenant-less session", async () => {
    state.session = sess("ANALYST");
    const res = await post({ event: "e" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("TENANT_REQUIRED");
  });

  it("403 for VIEWER writes, but VIEWER may read buffer status", async () => {
    state.session = sess("VIEWER", 3);
    expect((await post({ event: "e" })).status).toBe(403);
    expect((await GET(new NextRequest(URL_))).status).toBe(200);
  });

  it("accepts ANALYST session and tags the event with the session tenant", async () => {
    state.session = sess("ANALYST", 42);
    const seen: any[] = [];
    registerStreamSubscriber("stream-ingest", (d) => seen.push(d));
    // a client-supplied tenantId inside the body must not win
    const res = await post({ event: "e", payload: { tenantId: 999 }, tenantId: 999 });
    expect(res.status).toBe(200);
    expect(seen[0].tenantId).toBe(42);
  });

  it("validates input shape", async () => {
    state.session = sess("ADMIN", 1);
    expect((await post("not json")).status).toBe(400);
    expect((await post([1, 2])).status).toBe(400);
    expect((await post({ event: "x".repeat(201) })).status).toBe(400);
    expect((await post({ event: "e", payload: [1] })).status).toBe(400);
    expect((await post({ event: "e", source: 5 })).status).toBe(400);
    expect((await post({ event: "e", timestamp: "garbage" })).status).toBe(400);
  });

  it("413 for oversized bodies", async () => {
    state.session = sess("ADMIN", 1);
    const big = { event: "e", payload: { blob: "a".repeat(300 * 1024) } };
    expect((await post(big)).status).toBe(413);
  });

  it("503 with Retry-After when the buffer is full", async () => {
    state.session = sess("ADMIN", 1);
    process.env.STREAM_MAX_QUEUE = "2";
    expect((await post({ event: "a" })).status).toBe(200);
    expect((await post({ event: "b" })).status).toBe(200);
    const res = await post({ event: "c" });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(getStreamBufferStatus().queueLength).toBe(2);
  });

  it("429 once the per-identity rate limit is exceeded", async () => {
    state.session = sess("ADMIN", 1);
    // exhaust the limiter for this identity using the same key the route uses
    const cfg = { windowMs: 60_000, maxRequests: 1200 };
    for (let i = 0; i < 1200; i++) checkRateLimit("user:5", "/api/sources/stream-ingest", cfg);
    const res = await post({ event: "e" });
    expect(res.status).toBe(429);
  });
});

describe("stream-bus tenant isolation helpers", () => {
  it("delivers tagged events only to the same tenant; untagged are system-wide", () => {
    expect(isVisibleToTenant({ tenantId: 1 }, 1)).toBe(true);
    expect(isVisibleToTenant({ tenantId: 1 }, 2)).toBe(false);
    expect(isVisibleToTenant({ tenantId: 1 }, undefined)).toBe(false);
    expect(isVisibleToTenant({ event: "x" }, 2)).toBe(true);
    expect(isVisibleToTenant("plain", 2)).toBe(true);
  });

  it("tagWithTenant overwrites client-supplied tenantId and wraps non-objects", () => {
    expect(tagWithTenant({ a: 1, tenantId: 999 }, 7)).toEqual({ a: 1, tenantId: 7 });
    expect(tagWithTenant("x", 7)).toEqual({ value: "x", tenantId: 7 });
    expect(tagWithTenant([1], 7)).toEqual({ value: [1], tenantId: 7 });
  });

  it("subscribers filtering with the helper never see another tenant's events", () => {
    resetStreamBus();
    const a: any[] = [];
    const b: any[] = [];
    registerStreamSubscriber("alerts", (d) => isVisibleToTenant(d, 1) && a.push(d));
    registerStreamSubscriber("alerts", (d) => isVisibleToTenant(d, 2) && b.push(d));
    broadcastStreamEvent("alerts", { tenantId: 1, title: "A only" });
    broadcastStreamEvent("alerts", { tenantId: 2, title: "B only" });
    broadcastStreamEvent("alerts", { title: "system" });
    expect(a.map((e) => e.title)).toEqual(["A only", "system"]);
    expect(b.map((e) => e.title)).toEqual(["B only", "system"]);
  });
});
