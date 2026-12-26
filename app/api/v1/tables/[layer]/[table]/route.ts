import { NextRequest, NextResponse } from "next/server";
import { authorizeDataApi } from "@/lib/data-api";
import { canReadTable } from "@/lib/table-access";
import { STREAM_FORMATS, streamTable, type StreamFormat } from "@/lib/table-stream";

/** Streams a whole Silver or Gold table. ?format=json|ndjson|csv|tsv and an optional ?limit. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ layer: string; table: string }> }) {
  const caller = await authorizeDataApi(req);
  if (caller instanceof NextResponse) return caller;
  const { layer, table } = await params;
  const format = (req.nextUrl.searchParams.get("format") || "json").toLowerCase();
  const rawLimit = req.nextUrl.searchParams.get("limit");
  const limit = rawLimit === null ? null : Number(rawLimit);
  if (!Object.hasOwn(STREAM_FORMATS, format)) {
    return NextResponse.json({ error: "format harus json, ndjson, csv, atau tsv" }, { status: 400 });
  }
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    return NextResponse.json({ error: "limit harus bilangan bulat positif" }, { status: 400 });
  }
  const allowed =
    ["silver", "gold"].includes(layer.toLowerCase()) && (await canReadTable(layer, table, caller.tenantId));
  const response = allowed
    ? await streamTable({ layer, table, format: format as StreamFormat, maskPii: true, limit })
    : null;
  return response ?? NextResponse.json({ error: "Tabel tidak ditemukan" }, { status: 404 });
}
