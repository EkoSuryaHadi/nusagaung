const DEFAULT_AI_BASE_URL = "https://ai.sumopod.com/v1";
const DEFAULT_AI_MODEL = "deepseek-v4-pro";

export type AiFeature = "copilot" | "dashboard" | "analyst" | "tanya_data";

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

const FEATURE_FLAG_ENV: Record<AiFeature, string> = {
  dashboard: "AI_ENABLE_VIZ",
  analyst: "AI_ENABLE_ANALYST",
  copilot: "AI_ENABLE_AGENT",
  tanya_data: "AI_ENABLE_AGENT",
};

/**
 * Checks whether an AI feature domain is enabled via environment kill switches:
 * - AI_ENABLE_VIZ (for dashboard generation/recommendations)
 * - AI_ENABLE_ANALYST (for automated data-analyst label refinement)
 * - AI_ENABLE_AGENT (for Copilot & Tanya Data LLM)
 * Enabled by default unless explicitly set to "false" or "0".
 */
export function isAiFeatureEnabled(feature: AiFeature): boolean {
  const envKey = FEATURE_FLAG_ENV[feature];
  const raw = (process.env[envKey] || "").trim().toLowerCase();
  return raw !== "false" && raw !== "0";
}

/**
 * Resolve OpenAI-compatible AI provider configuration from environment variables.
 * Uses shared provider/key defaults with optional per-feature model overrides:
 * - AI_MODEL_COPILOT (for /api/copilot/chat)
 * - AI_MODEL_DASHBOARD (for /api/dashboards/ai-generate & /api/dashboards/ai-recommend)
 * - AI_MODEL_ANALYST (for /api/lakehouse/analyze; falls back to AI_MODEL_DASHBOARD)
 * - AI_MODEL_TANYA_DATA (for /api/tanya-data; falls back to AI_MODEL_COPILOT)
 */
export function getAiConfig(feature: AiFeature): AiConfig {
  const apiKey = (process.env.AI_API_KEY || process.env.DEEPSEEK_API_KEY || "").trim();
  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_AI_BASE_URL).trim().replace(/\/+$/, "");

  let featureModel: string | undefined;
  switch (feature) {
    case "copilot":
      featureModel = process.env.AI_MODEL_COPILOT;
      break;
    case "dashboard":
      featureModel = process.env.AI_MODEL_DASHBOARD;
      break;
    case "analyst":
      featureModel = process.env.AI_MODEL_ANALYST || process.env.AI_MODEL_DASHBOARD;
      break;
    case "tanya_data":
      featureModel = process.env.AI_MODEL_TANYA_DATA || process.env.AI_MODEL_COPILOT;
      break;
  }

  const model = (featureModel || process.env.AI_MODEL || DEFAULT_AI_MODEL).trim();

  return { apiKey, baseUrl, model };
}
