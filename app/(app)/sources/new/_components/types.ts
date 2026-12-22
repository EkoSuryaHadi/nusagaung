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
}
