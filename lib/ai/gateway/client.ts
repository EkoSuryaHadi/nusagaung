import { getAiConfig, isAiFeatureEnabled, type AiFeature } from "./config";
import {
  AI_FEATURE_DISABLED,
  AI_KEY_MISSING,
  describeAiException,
  describeAiHttpError,
} from "./status";
import { recordAiUsage } from "./usage";

export interface GatewayToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface GatewayChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | null;
  tool_call_id?: string;
  tool_calls?: GatewayToolCall[];
}

export interface GatewayToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
}

export interface ChatCompletionRequest {
  feature: AiFeature;
  tenantId?: number | null;
  messages: GatewayChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  tools?: GatewayToolDefinition[];
  toolChoice?: "auto" | "none";
}

export interface ChatCompletionResult {
  ok: boolean;
  reason?: "disabled" | "missing_key" | "http_error" | "exception";
  status?: number;
  errorBody?: string;
  notice?: string;
  content: string | null;
  toolCalls: GatewayToolCall[] | null;
  finishReason: string;
  model?: string;
}

const DEFAULT_TIMEOUT_MS = 25000;

/**
 * Single OpenAI-compatible chat completions client for all GaungNusa AI features.
 * Enforces feature kill switches, config resolution, timeouts, safe error reading, and usage tracking.
 */
export async function callChatCompletion(
  req: ChatCompletionRequest
): Promise<ChatCompletionResult> {
  if (!isAiFeatureEnabled(req.feature)) {
    return {
      ok: false,
      reason: "disabled",
      notice: AI_FEATURE_DISABLED,
      content: null,
      toolCalls: null,
      finishReason: "disabled",
    };
  }

  const { apiKey, baseUrl, model } = getAiConfig(req.feature);
  if (!apiKey) {
    return {
      ok: false,
      reason: "missing_key",
      notice: AI_KEY_MISSING,
      content: null,
      toolCalls: null,
      finishReason: "missing_key",
      model,
    };
  }

  const payload: Record<string, unknown> = {
    model,
    messages: req.messages,
  };
  if (req.temperature !== undefined) payload.temperature = req.temperature;
  if (req.maxTokens !== undefined) payload.max_tokens = req.maxTokens;
  if (req.tools && req.tools.length > 0) {
    payload.tools = req.tools;
    payload.tool_choice = req.toolChoice ?? "auto";
  }

  const maxRetries = Math.max(0, req.maxRetries ?? 0);
  const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const startedAt = Date.now();

  let lastResult: ChatCompletionResult | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const errorBody =
          typeof res.text === "function" ? await res.text().catch(() => "") : "";
        lastResult = {
          ok: false,
          reason: "http_error",
          status: res.status,
          errorBody,
          notice: describeAiHttpError(res.status),
          content: null,
          toolCalls: null,
          finishReason: "error",
          model,
        };
        if (res.status >= 502 && attempt < maxRetries) {
          continue;
        }
        recordAiUsage({
          timestamp: new Date().toISOString(),
          feature: req.feature,
          tenantId: req.tenantId ?? null,
          model,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          latencyMs: Date.now() - startedAt,
          ok: false,
          httpStatus: res.status,
        });
        return lastResult;
      }

      const data = await res.json();
      const choice = data?.choices?.[0];
      const message = choice?.message;
      const promptTokens = Number(data?.usage?.prompt_tokens) || 0;
      const completionTokens = Number(data?.usage?.completion_tokens) || 0;
      const totalTokens = Number(data?.usage?.total_tokens) || promptTokens + completionTokens;

      recordAiUsage({
        timestamp: new Date().toISOString(),
        feature: req.feature,
        tenantId: req.tenantId ?? null,
        model,
        promptTokens,
        completionTokens,
        totalTokens,
        latencyMs: Date.now() - startedAt,
        ok: true,
        httpStatus: 200,
      });

      return {
        ok: true,
        content: message?.content ?? null,
        toolCalls: message?.tool_calls ?? null,
        finishReason: choice?.finish_reason ?? "stop",
        model,
      };
    } catch (err) {
      lastResult = {
        ok: false,
        reason: "exception",
        notice: describeAiException(err),
        content: null,
        toolCalls: null,
        finishReason: "error",
        model,
      };
      if (attempt < maxRetries) {
        continue;
      }
      recordAiUsage({
        timestamp: new Date().toISOString(),
        feature: req.feature,
        tenantId: req.tenantId ?? null,
        model,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        ok: false,
      });
      return lastResult;
    }
  }

  return (
    lastResult ?? {
      ok: false,
      reason: "exception",
      notice: describeAiException(new Error("Unknown AI gateway error")),
      content: null,
      toolCalls: null,
      finishReason: "error",
      model,
    }
  );
}
