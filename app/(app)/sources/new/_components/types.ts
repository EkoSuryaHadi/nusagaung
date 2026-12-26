import type { CleaningSummary } from "@/lib/cleaning-summary";
import type { AnalysisSummary } from "@/lib/data-analyst/agent";

export interface PreviewRow {
  [key: string]: string;
}

export type ConnectorTab = "file" | "sheets" | "database";

export interface ImportedSource {
  id: number;
  name: string;
  rows: number;
  columns: number;
  bronzeTable?: string;
  /** Rows that did not fit the header; kept in Quarantine */
  rejectedRows?: number;
  /** Result of automatic cleaning; missing when it was off or failed */
  cleaning?: CleaningSummary;
  cleaningRequested: boolean;
  /** Result of the data analyst; missing when it did not run or failed */
  analysis?: AnalysisSummary;
}
