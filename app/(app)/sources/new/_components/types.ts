import type { CleaningSummary } from "@/lib/cleaning-summary";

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
  /** Result of automatic cleaning; missing when it was off or failed */
  cleaning?: CleaningSummary;
  cleaningRequested: boolean;
}
