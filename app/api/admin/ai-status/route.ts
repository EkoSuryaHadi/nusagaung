import { NextRequest, NextResponse } from "next/server";
import { getSession, verifySessionToken } from "@/lib/auth";
import {
  AI_PRIVACY_TIER,
  getAiConfig,
  getAiUsageSummary,
  isAiFeatureEnabled,
  type AiFeature,
  type AiPrivacyTier,
} from "@/lib/ai/gateway";

interface FeatureStatusItem {
  feature: AiFeature;
  label: string;
  domain: "viz" | "analyst" | "agent";
  envFlag: string;
  enabled: boolean;
  model: string;
  privacyTier: AiPrivacyTier;
}

const FEATURE_META: Array<{
  feature: AiFeature;
  label: string;
  domain: "viz" | "analyst" | "agent";
  envFlag: string;
}> = [
  { feature: "dashboard", label: "Dashboard AI (Visualisasi)", domain: "viz", envFlag: "AI_ENABLE_VIZ" },
  { feature: "analyst", label: "Data Analyst AI", domain: "analyst", envFlag: "AI_ENABLE_ANALYST" },
  { feature: "copilot", label: "Gaung Copilot", domain: "agent", envFlag: "AI_ENABLE_AGENT" },
  { feature: "tanya_data", label: "Tanya Data (SQL)", domain: "agent", envFlag: "AI_ENABLE_AGENT" },
];

async function getAuthSession(request: NextRequest) {
  let session = await getSession();
  if (!session) {
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      session = await verifySessionToken(authHeader.slice(7));
    }
  }
  return session;
}

function safeHostFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).host;
  } catch {
    return "invalid-url";
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getAuthSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role?.toUpperCase() !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Administrator yang dapat melihat status AI Gateway." },
        { status: 403 }
      );
    }

    const baseConfig = getAiConfig("dashboard");
    const features: FeatureStatusItem[] = FEATURE_META.map((meta) => {
      const cfg = getAiConfig(meta.feature);
      return {
        feature: meta.feature,
        label: meta.label,
        domain: meta.domain,
        envFlag: meta.envFlag,
        enabled: isAiFeatureEnabled(meta.feature),
        model: cfg.model,
        privacyTier: AI_PRIVACY_TIER[meta.feature],
      };
    });

    const usage = getAiUsageSummary(session.tenantId ?? null);

    return NextResponse.json({
      success: true,
      provider: {
        configured: Boolean(baseConfig.apiKey),
        baseUrlHost: safeHostFromUrl(baseConfig.baseUrl),
      },
      features,
      usage,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[ADMIN AI-STATUS GET ERROR]", err);
    return NextResponse.json(
      { error: "Gagal mengambil status AI Gateway: " + message },
      { status: 500 }
    );
  }
}
