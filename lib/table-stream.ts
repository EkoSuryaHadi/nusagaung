import { Readable } from "stream";
import { maskRowData } from "@/lib/masking";
import { quoteIdent, readQuery } from "@/lib/pg";
import { prisma } from "@/lib/prisma";

export const STREAM_FORMATS = {
  csv: { type: "text/csv", extension: "csv" },
  tsv: { type: "text/tab-separated-values", extension: "tsv" },
  json: { type: "application/json", extension: "json" },
  ndjson: { type: "application/x-ndjson", extension: "ndjson" },
} as const;
export type StreamFormat = keyof typeof STREAM_FORMATS;

export interface TableStreamOptions {
  layer: string;
  table: string;
  format: StreamFormat;
  maskPii: boolean;
  /** Empty for the whole table */
  limit?: number | null;
}

const cell = (value: unknown) =>
  `"${(value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value)).replace(/"/g, '""')}"`;

async function* serialize(options: TableStreamOptions, columns: string[]): AsyncGenerator<string> {
  const { layer, table, format, maskPii, limit } = options;
  const sql =
    `SELECT ${columns.map(quoteIdent).join(", ")} FROM ${quoteIdent(layer.toLowerCase())}.${quoteIdent(table)}` +
    (limit ? ` LIMIT ${Math.floor(limit)}` : "");
  const separator = format === "tsv" ? "\t" : ",";
  const delimited = format === "csv" || format === "tsv";
  if (delimited) yield columns.map(cell).join(separator) + "\n";
  if (format === "json") yield "[";
  let first = true;
  for await (const batch of readQuery(sql)) {
    const rows = maskPii ? batch.map(maskRowData) : batch;
    if (delimited) {
      yield rows.map((row) => columns.map((c) => cell(row[c])).join(separator) + "\n").join("");
    } else if (format === "ndjson") {
      yield rows.map((row) => JSON.stringify(row) + "\n").join("");
    } else {
      yield (first ? "\n" : ",\n") + rows.map((row) => JSON.stringify(row)).join(",\n");
    }
    first = false;
  }
  if (format === "json") yield "\n]\n";
}

/** Streams a table of any size. The caller must have checked access. Null when it has no columns. */
export async function streamTable(options: TableStreamOptions): Promise<Response | null> {
  const found = (await prisma.$queryRawUnsafe(
    `SELECT column_name::text AS name FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
    options.layer.toLowerCase(),
    options.table
  )) as { name: string }[];
  if (found.length === 0) return null;
  const { type, extension } = STREAM_FORMATS[options.format];
  const body = Readable.toWeb(Readable.from(serialize(options, found.map((c) => c.name)))) as ReadableStream;
  return new Response(body.pipeThrough(new TextEncoderStream()), {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${options.layer.toLowerCase()}_${options.table}.${extension}"`,
      "Cache-Control": "no-store",
    },
  });
}
