// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import bcrypt from "bcryptjs";

const db = vi.hoisted(() => ({ users: new Map<string, any>(), lookups: 0 }));
vi.mock("@/lib/prisma", () => ({
  default: {
    user: {
      findUnique: async ({ where }: any) => {
        db.lookups++;
        return db.users.get(where.email) ?? null;
      },
    },
  },
}));

import { POST } from "../../app/api/auth/login/route";
import { resetRateLimitStore, __setRateLimitRedisForTests } from "../rate-limit";
import { checkLoginLock } from "../login-lockout";

const PASSWORD = "correct-horse-battery";
const hash = bcrypt.hashSync(PASSWORD, 4);

function login(email: string, password: string, ip = "203.0.113.10") {
  return POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ email, password }),
    })
  );
}

describe("login failure lockout", () => {
  beforeEach(() => {
    resetRateLimitStore();
    __setRateLimitRedisForTests(null);
    db.lookups = 0;
    db.users.clear();
    db.users.set("alice@example.com", {
      id: 1, name: "Alice", email: "alice@example.com", password: hash, role: "ANALYST",
      tenant: { id: 3, name: "T", slug: "t" },
    });
    delete process.env.LOGIN_MAX_FAILURES_PER_IP;
  });
  afterEach(() => __setRateLimitRedisForTests(undefined));

  it("logs in with correct credentials", async () => {
    const res = await login("Alice@Example.com ", PASSWORD);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  it("returns the same 401 for unknown account and wrong password (no enumeration)", async () => {
    const wrong = await login("alice@example.com", "nope");
    const unknown = await login("ghost@example.com", "nope");
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("locks an email+IP pair after 10 failures with 429 and Retry-After, without hitting the DB", async () => {
    for (let i = 0; i < 10; i++) expect((await login("alice@example.com", "bad")).status).toBe(401);
    const lookupsBefore = db.lookups;
    const locked = await login("alice@example.com", PASSWORD); // even the right password is refused
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(db.lookups).toBe(lookupsBefore);
  });

  it("locks unknown emails the same way (lockout does not reveal account existence)", async () => {
    for (let i = 0; i < 10; i++) await login("ghost@example.com", "bad");
    expect((await login("ghost@example.com", "bad")).status).toBe(429);
  });

  it("a different IP is not locked by the first IP's failures", async () => {
    for (let i = 0; i < 10; i++) await login("alice@example.com", "bad", "203.0.113.10");
    expect((await login("alice@example.com", PASSWORD, "198.51.100.7")).status).toBe(200);
  });

  it("successful login resets the failure counters", async () => {
    for (let i = 0; i < 9; i++) await login("alice@example.com", "bad");
    expect((await login("alice@example.com", PASSWORD)).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await login("alice@example.com", "bad")).status).toBe(401);
    expect((await login("alice@example.com", PASSWORD)).status).toBe(200);
  });

  it("per-account ceiling blocks distributed guessing across many IPs", async () => {
    for (let i = 0; i < 30; i++) await login("alice@example.com", "bad", `198.51.100.${i}`);
    const res = await login("alice@example.com", PASSWORD, "192.0.2.99");
    expect(res.status).toBe(429);
    expect((await checkLoginLock("alice@example.com", "192.0.2.99")).locked).toBe(true);
  });

  it("honours LOGIN_MAX_FAILURES_PER_IP", async () => {
    process.env.LOGIN_MAX_FAILURES_PER_IP = "3";
    for (let i = 0; i < 3; i++) await login("alice@example.com", "bad");
    expect((await login("alice@example.com", PASSWORD)).status).toBe(429);
  });

  it("validates input shape and never echoes internal errors", async () => {
    expect((await login("", "x")).status).toBe(400);
    const bad = await POST(new Request("http://localhost/api/auth/login", { method: "POST", body: "{not json" }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).not.toMatch(/JSON|Unexpected|position/i);
  });
});
