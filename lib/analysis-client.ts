import { authFetch } from "@/lib/auth-client";
import type { CleaningSummary } from "@/lib/cleaning-summary";
import type { AnalysisSummary } from "@/lib/data-analyst/agent";

/**
 * Has the data analyst prepare freshly cleaned data for charts. Undefined when there is
 * nothing to analyse or it failed: the cleaned data is still usable, so this never throws.
 */
export async function analyzeCleanedData(
  cleaning: CleaningSummary | undefined,
  name: string
): Promise<AnalysisSummary | undefined> {
  if (!cleaning || cleaning.cleanRows === 0) return undefined;
  try {
    const res = await authFetch("/api/lakehouse/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table: cleaning.table, name }),
    });
    const data = await res.json();
    return res.ok && typeof data?.dataSource === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

/** The best table to chart: prepared by the analyst, else cleaned, else the original. */
export function chartDataSource(source: {
  analysis?: AnalysisSummary;
  cleaning?: CleaningSummary;
  bronzeTable?: string;
}): string | null {
  if (source.analysis) return source.analysis.dataSource;
  if (source.cleaning && source.cleaning.cleanRows > 0) return `silver/${source.cleaning.table}`;
  return source.bronzeTable ? `bronze/${source.bronzeTable}` : null;
}
