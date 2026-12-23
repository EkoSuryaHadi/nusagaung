// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  checkRateLimitAsync,
  incrementCounter,
  peekCounter,
  clearCounter,
  getClientIp,
  getRateLimitBucket,
  resetRateLimitStore,
  __setRateLimitRedisForTests,
  type RateLimitRedis,
} from "../rate-limit";
import { proxy } from "../../proxy";

/** Faithful in-memory stand-in for the Lua window script (shared "server" state). */
function fakeRedis() {
  const store = new Map<string, { count: number; expiresAt: number }>();
  const calls: string[] = [];
  const client: RateLimitRedis = {
    async eval(_script, { keys, arguments: args }) {
      const key = keys[0];
      calls.push(key);
      const now = Date.now();
      let e = store.get(key);
      if (!e || e.expiresAt <= now) e = { count: 0, expiresAt: now + Number(args[0]) };
      e.count++;
      store.set(key, e);
      return [e.count, e.expiresAt - now];
    },
  };
  return { client, store, calls };
}

const cfg = { windowMs: 60_000, maxRequests: 3 };

describe("checkRateLimitAsync (Redis)", () => {
  beforeEach(() => resetRateLimitStore());
  afterEach(() => {
    __setRateLimitRedisForTests(undefined);
    vi.restoreAllMocks();
  });

  it("counts atomically in Redis and blocks past the limit", async () => {
    const { client } = fakeRedis();
    __setRateLimitRedisForTests(client);
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await checkRateLimitAsync("user:1", "/api/x", cfg));
    expect(r.map((x) => x.allowed)).toEqual([true, true, true, false]);
    expect(r[0].remaining).toBe(2);
    expect(r[3].remaining).toBe(0);
    expect(r[3].retryAfter).toBeGreaterThanOrEqual(1);
  });

  it("is shared across instances: two limiters on one Redis see one budget", async () => {
    const { client } = fakeRedis();
    __setRateLimitRedisForTests(client);
    await checkRateLimitAsync("user:1", "/api/x", cfg);
    await checkRateLimitAsync("user:1", "/api/x", cfg);
    resetRateLimitStore(); // a second "instance" has empty local memory
    await checkRateLimitAsync("user:1", "/api/x", cfg);
    expect((await checkRateLimitAsync("user:1", "/api/x", cfg)).allowed).toBe(false);
  });

  it("falls back to the in-memory limiter when Redis errors, then backs off", async () => {
    const eval_ = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    __setRateLimitRedisForTests({ eval: eval_ });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = [];
    for (let i = 0; i < 4; i++) out.push(await checkRateLimitAsync("user:9", "/api/x", cfg));
    expect(out.map((x) => x.allowed)).toEqual([true, true, true, false]); // still limited locally
    expect(eval_).toHaveBeenCalledTimes(1); // circuit open after the first failure
  });

  it("uses the in-memory limiter when Redis is not configured", async () => {
    __setRateLimitRedisForTests(null);
    const a = await checkRateLimitAsync("user:2", "/api/x", cfg);
    expect(a.allowed).toBe(true);
    expect(a.remaining).toBe(2);
  });
});

describe("limiter buckets", () => {
  it("collapses ids so /pipelines/1 and /pipelines/2 share one budget", async () => {
    resetRateLimitStore();
    const { client, calls } = fakeRedis();
    __setRateLimitRedisForTests(client);
    await checkRateLimitAsync("user:1", "/api/pipelines/1");
    await checkRateLimitAsync("user:1", "/api/pipelines/2");
    expect(new Set(calls).size).toBe(1);
    __setRateLimitRedisForTests(undefined);
  });

  it("maps paths to the expected classes", () => {
    expect(getRateLimitBucket("/api/auth/login")).toBe("auth");
    expect(getRateLimitBucket("/api/auth/forgot-password")).toBe("auth-other");
    expect(getRateLimitBucket("/api/lakehouse/gold/x")).toBe("query");
    expect(getRateLimitBucket("/api/users")).toBe("default");
  });
});

describe("getClientIp", () => {
  afterEach(() => delete process.env.TRUSTED_PROXY_HOPS);

  it("uses the proxy-appended (right-most) entry, not the client-supplied one", () => {
    expect(getClientIp("6.6.6.6, 203.0.113.9")).toBe("203.0.113.9");
  });
  it("honours TRUSTED_PROXY_HOPS", () => {
    process.env.TRUSTED_PROXY_HOPS = "2";
    expect(getClientIp("6.6.6.6, 203.0.113.9, 10.0.0.1")).toBe("203.0.113.9");
  });
  it("falls back to x-real-ip then 'unknown'", () => {
    expect(getClientIp(null, "198.51.100.4")).toBe("198.51.100.4");
    expect(getClientIp(null, null)).toBe("unknown");
  });
});

describe("proxy: anonymous auth endpoints are throttled", () => {
  beforeEach(() => {
    resetRateLimitStore();
    __setRateLimitRedisForTests(null);
  });
  afterEach(() => __setRateLimitRedisForTests(undefined));

  const login = (ip: string) =>
    proxy(
      new NextRequest("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
      })
    );

  it("allows 5 login attempts per IP per minute, then 429 with Retry-After", async () => {
    for (let i = 0; i < 5; i++) expect((await login("203.0.113.5")).status).toBe(200);
    const blocked = await login("203.0.113.5");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("does not let one IP's budget block another IP", async () => {
    for (let i = 0; i < 6; i++) await login("203.0.113.5");
    expect((await login("203.0.113.77")).status).toBe(200);
  });

  it("a spoofed left-most X-Forwarded-For does not reset the budget", async () => {
    for (let i = 0; i < 5; i++) await login(`${i}.${i}.${i}.${i}, 203.0.113.5`);
    expect((await login("9.9.9.9, 203.0.113.5")).status).toBe(429);
  });

  it("does not throttle GET on auth routes (e.g. session check)", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await proxy(new NextRequest("http://localhost/api/auth/session", { headers: { "x-forwarded-for": "203.0.113.5" } }));
      expect(res.status).toBe(200);
    }
  });
});

describe("failure counters (Redis)", () => {
  /** Script-aware fake: window INCR, PEEK (GET+PTTL) and DEL, backed by one shared map. */
  function counterRedis() {
    const store = new Map<string, { count: number; expiresAt: number }>();
    const client: RateLimitRedis = {
      async eval(script, { keys, arguments: args }) {
        const key = keys[0];
        const now = Date.now();
        const live = () => {
          const e = store.get(key);
          return e && e.expiresAt > now ? e : undefined;
        };
        if (script.includes("INCR")) {
          const e = live() ?? { count: 0, expiresAt: now + Number(args[0]) };
          e.count++;
          store.set(key, e);
          return [e.count, e.expiresAt - now];
        }
        if (script.includes("GET")) {
          const e = live();
          return e ? [e.count, e.expiresAt - now] : [0, 0];
        }
        store.delete(key); // DEL
        return 1;
      },
    };
    return client;
  }

  beforeEach(() => resetRateLimitStore());
  afterEach(() => __setRateLimitRedisForTests(undefined));

  it("increments, peeks without side effects, and clears", async () => {
    __setRateLimitRedisForTests(counterRedis());
    expect((await peekCounter("k")).count).toBe(0);
    await incrementCounter("k", 60_000);
    const c = await incrementCounter("k", 60_000);
    expect(c.count).toBe(2);
    expect(c.ttlMs).toBeGreaterThan(0);
    expect((await peekCounter("k")).count).toBe(2);
    expect((await peekCounter("k")).count).toBe(2);
    await clearCounter("k");
    expect((await peekCounter("k")).count).toBe(0);
  });

  it("falls back to memory counters when Redis fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    __setRateLimitRedisForTests({ eval: vi.fn().mockRejectedValue(new Error("down")) });
    await incrementCounter("m", 60_000);
    expect((await incrementCounter("m", 60_000)).count).toBe(2);
    expect((await peekCounter("m")).count).toBe(2);
  });
});
