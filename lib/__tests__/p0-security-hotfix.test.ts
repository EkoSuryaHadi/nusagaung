import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { validateSafeLakehouseSelect } from "../ai-sql-guard";
import {
  assertSafeOutboundUrl,
  isPrivateOrReservedIp,
  isCloudMetadataIp,
  SsrfBlockedError,
} from "../ssrf-guard";
import { getSessionCookieOptions, isHttpsRequest, signSession } from "../auth";
import { NextRequest } from "next/server";

// ── Pillar 2: AI SQL Cross-Schema & Multi-Tenant Isolation Guard ─────────
describe("P0-2: validateSafeLakehouseSelect", () => {
  const allowed = new Set([
    "gold.iot_daily_metrics",
    "silver.cleaned_orders",
    "bronze.raw_sales",
  ]);

  it("allows valid SELECT on tenant-registered gold/silver/bronze tables", async () => {
    const res = await validateSafeLakehouseSelect(
      'SELECT device_id, AVG("temp") AS avg_temp FROM "gold"."iot_daily_metrics" GROUP BY device_id LIMIT 20;',
      allowed
    );
    expect(res.safe).toBe(true);
    expect(res.sanitizedSql).not.toContain(";");
  });

  it("allows valid JOIN between two authorized tenant tables", async () => {
    const res = await validateSafeLakehouseSelect(
      'SELECT a.id, b.amount FROM "silver"."cleaned_orders" a JOIN bronze.raw_sales b ON a.id = b.id LIMIT 10',
      allowed
    );
    expect(res.safe).toBe(true);
  });

  it("allows WITH CTE querying authorized tenant table", async () => {
    const res = await validateSafeLakehouseSelect(
      'WITH daily AS (SELECT device_id, temp FROM "gold"."iot_daily_metrics") SELECT * FROM daily LIMIT 10',
      allowed
    );
    expect(res.safe).toBe(true);
  });

  it("blocks access to public.User and public schema tables", async () => {
    const r1 = await validateSafeLakehouseSelect('SELECT email, password FROM public."User"', allowed);
    expect(r1.safe).toBe(false);

    const r2 = await validateSafeLakehouseSelect('SELECT * FROM "public"."ApiConnector"', allowed);
    expect(r2.safe).toBe(false);
  });

  it("blocks unqualified table names that could resolve to public schema", async () => {
    const res = await validateSafeLakehouseSelect('SELECT * FROM "User"', allowed);
    expect(res.safe).toBe(false);
  });

  it("blocks information_schema and pg_catalog system schemas", async () => {
    expect(
      (await validateSafeLakehouseSelect("SELECT * FROM information_schema.tables", allowed)).safe
    ).toBe(false);
    expect(
      (await validateSafeLakehouseSelect("SELECT * FROM pg_catalog.pg_shadow", allowed)).safe
    ).toBe(false);
  });

  it("blocks tables belonging to another tenant (not in allowedTables)", async () => {
    const res = await validateSafeLakehouseSelect(
      'SELECT * FROM "gold"."other_tenant_secrets" LIMIT 10',
      allowed
    );
    expect(res.safe).toBe(false);
  });

  it("blocks stacked queries, SQL comments, DML/DDL, and dangerous PG functions", async () => {
    expect(
      (await validateSafeLakehouseSelect(
        'SELECT * FROM "gold"."iot_daily_metrics"; DROP TABLE "gold"."iot_daily_metrics"',
        allowed
      )).safe
    ).toBe(false);

    expect(
      (await validateSafeLakehouseSelect(
        'SELECT * FROM "gold"."iot_daily_metrics" -- bypass',
        allowed
      )).safe
    ).toBe(false);

    expect(
      (await validateSafeLakehouseSelect(
        'SELECT * FROM /* comment */ "gold"."iot_daily_metrics"',
        allowed
      )).safe
    ).toBe(false);

    expect(
      (await validateSafeLakehouseSelect("SELECT pg_read_file('/etc/passwd')", allowed)).safe
    ).toBe(false);

    expect(
      (await validateSafeLakehouseSelect(
        'SELECT pg_sleep(10) FROM "gold"."iot_daily_metrics"',
        allowed
      )).safe
    ).toBe(false);

    expect(
      (await validateSafeLakehouseSelect(
        "SELECT * FROM dblink('host=127.0.0.1', 'SELECT 1') AS t(a int)",
        allowed
      )).safe
    ).toBe(false);
  });
});

// ── Pillar 4: SSRF Guard ─────────────────────────────────────────────────
describe("P0-4: SSRF Guard (lib/ssrf-guard.ts)", () => {
  const originalAllowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_WEBHOOKS;
  });

  afterEach(() => {
    if (originalAllowPrivate === undefined) {
      delete process.env.ALLOW_PRIVATE_WEBHOOKS;
    } else {
      process.env.ALLOW_PRIVATE_WEBHOOKS = originalAllowPrivate;
    }
  });

  it("identifies private, loopback, link-local, and metadata IPs", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.100")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);

    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isCloudMetadataIp("169.254.169.254")).toBe(true);
  });

  it("blocks localhost, RFC1918, metadata, internal Docker hosts, and non-HTTP schemes", async () => {
    const blockedUrls = [
      "http://127.0.0.1:8080/admin",
      "http://localhost:3006/api/metrics",
      "http://169.254.169.254/latest/meta-data/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://10.0.0.12/internal",
      "http://172.16.5.4/hook",
      "http://192.168.1.50/erp",
      "http://[::1]:3000/",
      "http://minio:9000/bucket",
      "http://postgres:5432/",
      "file:///etc/passwd",
      "gopher://127.0.0.1:6379/_INFO",
    ];

    for (const url of blockedUrls) {
      await expect(
        assertSafeOutboundUrl(url, { skipDnsLookup: true })
      ).rejects.toThrow(SsrfBlockedError);
    }
  });

  it("allows valid public HTTPS webhook URLs", async () => {
    const parsed = await assertSafeOutboundUrl(
      "https://hooks.slack.com/services/T000/B000/XXXX",
      { skipDnsLookup: true }
    );
    expect(parsed.hostname).toBe("hooks.slack.com");
  });

  it("honors ALLOW_PRIVATE_WEBHOOKS=true for RFC1918 while still blocking cloud metadata", async () => {
    process.env.ALLOW_PRIVATE_WEBHOOKS = "true";

    const internalErp = await assertSafeOutboundUrl("http://192.168.1.50:8080/webhook", {
      skipDnsLookup: true,
    });
    expect(internalErp.hostname).toBe("192.168.1.50");

    await expect(
      assertSafeOutboundUrl("http://169.254.169.254/latest/meta-data/", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(SsrfBlockedError);
  });
});

// ── Pillar 5: Cookie Flags & Production Secret Fail-Fast ─────────────────
describe("P0-5: Cookie Hardening & Secret Fail-Fast", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("always sets httpOnly=true and respects HTTPS/COOKIE_SECURE dynamically", () => {
    delete process.env.COOKIE_SECURE;

    const httpReq = new Request("http://103.1.2.3:3006/api/auth/login");
    expect(isHttpsRequest(httpReq)).toBe(false);
    const httpOpts = getSessionCookieOptions(httpReq);
    expect(httpOpts.httpOnly).toBe(true);
    expect(httpOpts.secure).toBe(false);
    expect(httpOpts.sameSite).toBe("lax");

    const httpsReq = new Request("https://app.gaungnusa.id/api/auth/login");
    expect(isHttpsRequest(httpsReq)).toBe(true);
    expect(getSessionCookieOptions(httpsReq).secure).toBe(true);

    const proxiedReq = new Request("http://localhost:3006/api/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(isHttpsRequest(proxiedReq)).toBe(true);
  });

  it("fails fast in production runtime when SESSION_SECRET is missing or too short", async () => {
    (process.env as any).NODE_ENV = "production";
    delete process.env.NEXT_PHASE;
    delete process.env.SESSION_SECRET;

    await expect(
      signSession({
        id: 1,
        userId: 1,
        name: "Test",
        email: "t@test.id",
        role: "ANALYST",
      })
    ).rejects.toThrow(/SESSION_SECRET/);
  });
});

// ── Pillar 1: OAuth Callback Demo Bypass & CSRF State Guard ──────────────
describe("P0-1: OAuth Callback Security", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("blocks ?demo=true in production with 403 Forbidden", async () => {
    (process.env as any).NODE_ENV = "production";
    delete process.env.ALLOW_DEMO_OAUTH;

    const { GET } = await import("@/app/api/auth/callback/google/route");
    const req = new Request(
      "https://app.gaungnusa.id/api/auth/callback/google?code=fake&state=abc&demo=true",
      { headers: { cookie: "google_oauth_state=abc" } }
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("rejects OAuth callback when CSRF state cookie is missing or mismatched", async () => {
    (process.env as any).NODE_ENV = "development";
    const { GET } = await import("@/app/api/auth/callback/google/route");
    const req = new Request(
      "http://localhost:3000/api/auth/callback/google?code=validcode&state=attacker_state&demo=true",
      { headers: { cookie: "google_oauth_state=real_state" } }
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("error=");
  });
});

// ── Pillar 3: Unauthenticated Route Rejection ────────────────────────────
describe("P0-3: Endpoint Authentication Enforcement", () => {
  it("rejects unauthenticated GET /api/metrics with 401", async () => {
    const { GET } = await import("@/app/api/metrics/route");
    const req = new NextRequest("http://localhost:3000/api/metrics");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated POST /api/sources/stream-ingest without X-Ingest-Key or session", async () => {
    const originalKey = process.env.STREAM_INGEST_KEY;
    process.env.STREAM_INGEST_KEY = "super-secret-ingest-key-123";
    try {
      const { POST } = await import("@/app/api/sources/stream-ingest/route");
      const req = new NextRequest("http://localhost:3000/api/sources/stream-ingest", {
        method: "POST",
        headers: { "content-type": "application/json", "x-ingest-key": "wrong-key" },
        body: JSON.stringify({ event: "sensor_ping" }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
    } finally {
      if (originalKey === undefined) delete process.env.STREAM_INGEST_KEY;
      else process.env.STREAM_INGEST_KEY = originalKey;
    }
  });

  it("rejects unauthenticated GET/POST /api/stream and /api/health-monitor with 401", async () => {
    const streamRoute = await import("@/app/api/stream/route");
    const streamRes = await streamRoute.GET(new NextRequest("http://localhost:3000/api/stream"));
    expect(streamRes.status).toBe(401);

    const streamPostRes = await streamRoute.POST(
      new NextRequest("http://localhost:3000/api/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: "alerts", data: { msg: "spoof" } }),
      })
    );
    expect(streamPostRes.status).toBe(401);

    const healthMonitorRoute = await import("@/app/api/health-monitor/route");
    const hmGet = await healthMonitorRoute.GET();
    expect(hmGet.status).toBe(401);

    const hmPost = await healthMonitorRoute.POST(
      new NextRequest("http://localhost:3000/api/health-monitor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "clear-spill" }),
      })
    );
    expect(hmPost.status).toBe(401);
  });
});
