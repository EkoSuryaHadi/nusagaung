import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { recordAiUsage, resetAiUsage } from "@/lib/ai/gateway";

const mockGetSession = vi.fn();
const mockVerifySessionToken = vi.fn();

vi.mock("@/lib/auth", () => ({
  getSession: () => mockGetSession(),
  verifySessionToken: (token: string) => mockVerifySessionToken(token),
}));

import { GET } from "@/app/api/admin/ai-status/route";

describe("GET /api/admin/ai-status", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetAiUsage();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetAiUsage();
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetSession.mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/admin/ai-status");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-ADMIN users", async () => {
    mockGetSession.mockResolvedValue({ userId: 2, role: "ANALYST", tenantId: 7 });
    const req = new NextRequest("http://localhost:3000/api/admin/ai-status");
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("returns sanitized provider status, feature flags, and tenant-scoped usage for ADMIN", async () => {
    process.env.AI_API_KEY = "sk-super-secret-do-not-leak";
    process.env.AI_BASE_URL = "https://ai.example.internal:8443/v1?token=secret";
    process.env.AI_ENABLE_AGENT = "false";
    process.env.AI_ENABLE_VIZ = "true";

    recordAiUsage({
      timestamp: new Date().toISOString(),
      feature: "dashboard",
      tenantId: 7,
      model: "deepseek-v4-pro",
      promptTokens: 120,
      completionTokens: 80,
      totalTokens: 200,
      latencyMs: 350,
      ok: true,
    });
    recordAiUsage({
      timestamp: new Date().toISOString(),
      feature: "copilot",
      tenantId: 99,
      model: "deepseek-v4-pro",
      promptTokens: 500,
      completionTokens: 500,
      totalTokens: 1000,
      latencyMs: 600,
      ok: true,
    });

    mockGetSession.mockResolvedValue({ userId: 1, role: "ADMIN", tenantId: 7 });
    const req = new NextRequest("http://localhost:3000/api/admin/ai-status");
    const res = await GET(req);
    expect(res.status).toBe(200);

    const rawText = await res.text();
    expect(rawText).not.toContain("sk-super-secret-do-not-leak");
    expect(rawText).not.toContain("token=secret");

    const body = JSON.parse(rawText);
    expect(body.provider).toEqual({
      configured: true,
      baseUrlHost: "ai.example.internal:8443",
    });

    const dashboardFeat = body.features.find((f: { feature: string }) => f.feature === "dashboard");
    const copilotFeat = body.features.find((f: { feature: string }) => f.feature === "copilot");
    expect(dashboardFeat.enabled).toBe(true);
    expect(dashboardFeat.privacyTier).toBe("metadata_only");
    expect(copilotFeat.enabled).toBe(false);
    expect(copilotFeat.privacyTier).toBe("governed_readonly_sql");

    expect(body.usage.totalCalls).toBe(1);
    expect(body.usage.totalTokens).toBe(200);
    expect(body.usage.byFeature.dashboard?.totalTokens).toBe(200);
    expect(body.usage.byFeature.copilot).toBeUndefined();
  });
});
