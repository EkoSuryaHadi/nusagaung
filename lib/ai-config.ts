const DEFAULT_AI_BASE_URL = "https://ai.sumopod.com/v1";
const DEFAULT_AI_MODEL = "deepseek-v4-pro";

export type AiFeature = "copilot" | "dashboard";

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/**
 * Resolve OpenAI-compatible AI provider configuration from environment variables.
 * Uses shared provider/key defaults with optional per-feature model overrides:
 * - AI_MODEL_COPILOT (for /api/copilot/chat)
 * - AI_MODEL_DASHBOARD (for /api/dashboards/ai-generate & /api/dashboards/ai-recommend)
 */
export function getAiConfig(feature: AiFeature): AiConfig {
  const apiKey = (process.env.AI_API_KEY || process.env.DEEPSEEK_API_KEY || "").trim();
  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_AI_BASE_URL).trim().replace(/\/+$/, "");
  const featureModel =
    feature === "copilot"
      ? process.env.AI_MODEL_COPILOT
      : process.env.AI_MODEL_DASHBOARD;
  const model = (featureModel || process.env.AI_MODEL || DEFAULT_AI_MODEL).trim();

  return { apiKey, baseUrl, model };
}
