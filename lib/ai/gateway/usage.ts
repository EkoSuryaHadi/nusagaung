import type { AiFeature } from "./config";

export interface AiUsageRecord {
  timestamp: string;
  feature: AiFeature;
  tenantId: number | null;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  ok: boolean;
  httpStatus?: number;
}

export interface AiUsageSummary {
  totalCalls: number;
  failedCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  byFeature: Partial<Record<AiFeature, { calls: number; failedCalls: number; totalTokens: number }>>;
}

const MAX_RECORDS = 500;
const usageRing: AiUsageRecord[] = [];

export function recordAiUsage(entry: AiUsageRecord): void {
  if (usageRing.length >= MAX_RECORDS) {
    usageRing.shift();
  }
  usageRing.push(entry);
}

export function getAiUsageSummary(tenantId?: number | null): AiUsageSummary {
  const filtered =
    tenantId === undefined
      ? usageRing
      : usageRing.filter((r) => r.tenantId === tenantId);

  const byFeature: AiUsageSummary["byFeature"] = {};
  let failedCalls = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;

  for (const r of filtered) {
    if (!r.ok) failedCalls++;
    promptTokens += r.promptTokens;
    completionTokens += r.completionTokens;
    totalTokens += r.totalTokens;

    const bucket = byFeature[r.feature] ?? { calls: 0, failedCalls: 0, totalTokens: 0 };
    bucket.calls++;
    if (!r.ok) bucket.failedCalls++;
    bucket.totalTokens += r.totalTokens;
    byFeature[r.feature] = bucket;
  }

  return {
    totalCalls: filtered.length,
    failedCalls,
    promptTokens,
    completionTokens,
    totalTokens,
    byFeature,
  };
}

export function resetAiUsage(): void {
  usageRing.length = 0;
}
