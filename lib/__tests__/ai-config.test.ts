import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getAiConfig } from "@/lib/ai-config";

const ENV_KEYS = [
  "AI_API_KEY",
  "DEEPSEEK_API_KEY",
  "AI_BASE_URL",
  "AI_MODEL",
  "AI_MODEL_COPILOT",
  "AI_MODEL_DASHBOARD",
] as const;

describe("getAiConfig", () => {
  const backup: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      backup[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = backup[key];
      }
    }
  });

  it("uses defaults and falls back to DEEPSEEK_API_KEY", () => {
    process.env.DEEPSEEK_API_KEY = "sk-deepseek";
    const copilot = getAiConfig("copilot");
    const dashboard = getAiConfig("dashboard");

    expect(copilot).toEqual({
      apiKey: "sk-deepseek",
      baseUrl: "https://ai.sumopod.com/v1",
      model: "deepseek-v4-pro",
    });
    expect(dashboard).toEqual(copilot);
  });

  it("prefers AI_API_KEY, strips trailing slash, and applies shared AI_MODEL", () => {
    process.env.DEEPSEEK_API_KEY = "sk-old";
    process.env.AI_API_KEY = "sk-new";
    process.env.AI_BASE_URL = "https://openrouter.ai/api/v1///";
    process.env.AI_MODEL = "openai/gpt-4.1-mini";

    expect(getAiConfig("copilot")).toEqual({
      apiKey: "sk-new",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-4.1-mini",
    });
  });

  it("supports separate per-feature model overrides", () => {
    process.env.AI_API_KEY = "sk-shared";
    process.env.AI_MODEL = "deepseek-v4-pro";
    process.env.AI_MODEL_COPILOT = "anthropic/claude-sonnet-4";
    process.env.AI_MODEL_DASHBOARD = "google/gemini-2.5-flash";

    expect(getAiConfig("copilot").model).toBe("anthropic/claude-sonnet-4");
    expect(getAiConfig("dashboard").model).toBe("google/gemini-2.5-flash");
  });
});
