// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import path from "path";
import {
  AI_FEATURE_DISABLED,
  AI_KEY_MISSING,
  AI_PRIVACY_TIER,
  callChatCompletion,
  getAiConfig,
  getAiUsageSummary,
  isAiFeatureEnabled,
  resetAiUsage,
  stripMarkdownCodeFence,
} from "@/lib/ai/gateway";

const root = path.resolve(__dirname, "../..");

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("AI Gateway — config, kill switches, client, usage & architecture invariants", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    resetAiUsage();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("AI_BASE_URL", "");
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_MODEL_COPILOT", "");
    vi.stubEnv("AI_MODEL_DASHBOARD", "");
    vi.stubEnv("AI_MODEL_ANALYST", "");
    vi.stubEnv("AI_MODEL_TANYA_DATA", "");
    vi.stubEnv("AI_ENABLE_VIZ", "");
    vi.stubEnv("AI_ENABLE_ANALYST", "");
    vi.stubEnv("AI_ENABLE_AGENT", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("resolves per-feature models and fallback chains without altering AiConfig shape", () => {
    vi.stubEnv("AI_API_KEY", "sk-test");
    vi.stubEnv("AI_MODEL", "base-model");
    vi.stubEnv("AI_MODEL_DASHBOARD", "viz-model");
    vi.stubEnv("AI_MODEL_COPILOT", "agent-model");

    // analyst falls back to AI_MODEL_DASHBOARD, tanya_data falls back to AI_MODEL_COPILOT
    expect(getAiConfig("analyst").model).toBe("viz-model");
    expect(getAiConfig("tanya_data").model).toBe("agent-model");

    vi.stubEnv("AI_MODEL_ANALYST", "analyst-specific");
    vi.stubEnv("AI_MODEL_TANYA_DATA", "sql-specific");
    expect(getAiConfig("analyst").model).toBe("analyst-specific");
    expect(getAiConfig("tanya_data").model).toBe("sql-specific");
    expect(Object.keys(getAiConfig("dashboard")).sort()).toEqual(["apiKey", "baseUrl", "model"]);
  });

  it("enforces two-tier privacy mapping and feature kill switches", () => {
    expect(AI_PRIVACY_TIER).toEqual({
      dashboard: "metadata_only",
      analyst: "metadata_only",
      copilot: "governed_readonly_sql",
      tanya_data: "governed_readonly_sql",
    });

    expect(isAiFeatureEnabled("dashboard")).toBe(true);
    expect(isAiFeatureEnabled("analyst")).toBe(true);
    expect(isAiFeatureEnabled("copilot")).toBe(true);
    expect(isAiFeatureEnabled("tanya_data")).toBe(true);

    vi.stubEnv("AI_ENABLE_VIZ", "false");
    vi.stubEnv("AI_ENABLE_ANALYST", "0");
    vi.stubEnv("AI_ENABLE_AGENT", "FALSE");

    expect(isAiFeatureEnabled("dashboard")).toBe(false);
    expect(isAiFeatureEnabled("analyst")).toBe(false);
    expect(isAiFeatureEnabled("copilot")).toBe(false);
    expect(isAiFeatureEnabled("tanya_data")).toBe(false);
  });

  it("returns disabled or missing_key without calling fetch", async () => {
    vi.stubEnv("AI_ENABLE_VIZ", "false");
    const disabledRes = await callChatCompletion({
      feature: "dashboard",
      messages: [{ role: "user", content: "test" }],
    });
    expect(disabledRes).toMatchObject({
      ok: false,
      reason: "disabled",
      notice: AI_FEATURE_DISABLED,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("AI_ENABLE_VIZ", "");
    const missingKeyRes = await callChatCompletion({
      feature: "dashboard",
      messages: [{ role: "user", content: "test" }],
    });
    expect(missingKeyRes).toMatchObject({
      ok: false,
      reason: "missing_key",
      notice: AI_KEY_MISSING,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles happy path, tool_calls, HTTP 429 without .text(), and per-tenant usage accounting", async () => {
    vi.stubEnv("AI_API_KEY", "sk-test");
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '```json\n{"ok":true}\n```' }, finish_reason: "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 25, total_tokens: 125 },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  { id: "call_1", type: "function", function: { name: "list_tables", arguments: "{}" } },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
          usage: { prompt_tokens: 50, completion_tokens: 15, total_tokens: 65 },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
      });

    const r1 = await callChatCompletion({
      feature: "dashboard",
      tenantId: 7,
      messages: [{ role: "user", content: "buat chart" }],
    });
    expect(r1.ok).toBe(true);
    expect(stripMarkdownCodeFence(r1.content ?? "")).toBe('{"ok":true}');

    const r2 = await callChatCompletion({
      feature: "copilot",
      tenantId: 7,
      messages: [{ role: "user", content: "list" }],
    });
    expect(r2.ok).toBe(true);
    expect(r2.toolCalls?.[0].function.name).toBe("list_tables");

    const r3 = await callChatCompletion({
      feature: "analyst",
      tenantId: 9,
      messages: [{ role: "user", content: "label" }],
    });
    expect(r3).toMatchObject({ ok: false, reason: "http_error", status: 429 });
    expect(r3.notice).toContain("429");

    const t7 = getAiUsageSummary(7);
    expect(t7.totalCalls).toBe(2);
    expect(t7.failedCalls).toBe(0);
    expect(t7.totalTokens).toBe(190);

    const t9 = getAiUsageSummary(9);
    expect(t9.totalCalls).toBe(1);
    expect(t9.failedCalls).toBe(1);
  });

  it("enforces architectural boundaries: single /chat/completions client and no viz/analyst->agent imports", () => {
    const clientRel = path.join("lib", "ai", "gateway", "client.ts");
    const files = [...walkTsFiles(path.join(root, "app")), ...walkTsFiles(path.join(root, "lib"))];

    for (const file of files) {
      const rel = path.relative(root, file);
      if (rel.startsWith(`lib${path.sep}__tests__${path.sep}`)) continue;
      const src = fs.readFileSync(file, "utf8");

      if (rel !== clientRel) {
        expect(src, `${rel} must not call /chat/completions directly`).not.toContain("/chat/completions");
      }

      if (
        rel.startsWith(`lib${path.sep}ai${path.sep}viz${path.sep}`) ||
        rel.startsWith(`lib${path.sep}ai${path.sep}analyst${path.sep}`) ||
        rel.startsWith(`lib${path.sep}ai${path.sep}guard${path.sep}`) ||
        rel.startsWith(`lib${path.sep}ai${path.sep}gateway${path.sep}`)
      ) {
        expect(src, `${rel} must not import from lib/ai/agent`).not.toMatch(/ai\/agent|\.\.\/agent/);
      }
    }
  });
});
