import type { AiFeature } from "./config";

/**
 * Explicit two-tier privacy contract enforced by the GaungNusa AI Gateway:
 * - metadata_only: prompts may contain schema names and aggregate statistics, never raw cell text.
 * - governed_readonly_sql: prompts may generate/execute AST-guarded SELECT queries via gaung_ai_readonly.
 */
export type AiPrivacyTier = "metadata_only" | "governed_readonly_sql";

export const AI_PRIVACY_TIER: Record<AiFeature, AiPrivacyTier> = {
  dashboard: "metadata_only",
  analyst: "metadata_only",
  copilot: "governed_readonly_sql",
  tanya_data: "governed_readonly_sql",
};

/**
 * Strips leading markdown code fences (e.g. ```json, ```sql, ```) and trailing ``` from LLM output.
 */
export function stripMarkdownCodeFence(raw: string): string {
  return String(raw ?? "")
    .replace(/^\s*```(?:json|sql)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
}
