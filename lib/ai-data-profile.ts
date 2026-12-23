import { prisma } from "@/lib/prisma";
import { validateIdentifier } from "@/lib/queryGuard";
import { detectTableDomain, type TableDomain } from "@/lib/data-quality";
import {
  isDateLikeColumnName,
  isIdentifierOrCodeName,
  isSystemMetaColumn,
  isTemporalPartName,
  type SchemaCol,
} from "@/lib/ai-column-match";

export type InferredColumnKind = "numeric" | "date" | "category" | "id" | "system";

export interface ColumnProfileStats {
  distinctCount?: number;
  nonNullCount?: number;
  distinctRatio?: number;
  isUniqueId?: boolean;
  inferredKind?: InferredColumnKind;
  min?: number;
  max?: number;
  avg?: number;
  sampleValues?: string[];
}

export interface VisualDataProfile {
  domain: TableDomain;
  totalRows?: number;
  timeSpanHours?: number;
  columnStats: Record<string, ColumnProfileStats>;
  sampleValues: Record<string, string[]>;
  profiledAt: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const profileCache = new Map<string, { expiresAt: number; profile: VisualDataProfile }>();

export function clearVisualProfileCache(key?: string): void {
  if (key) profileCache.delete(key);
  else profileCache.clear();
}

const ISO_OR_DATE_VALUE_RE =
  /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[T ]\d{1,2}:\d{2}(?::\d{2})?)?|^\d{1,2}[-/]\d{1,2}[-/]\d{4}/;
const NUMERIC_VALUE_RE = /^-?\d+(?:\.\d+)?$/;

function tryParseSampleNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string") {
    const t = v.trim();
    if (!t || !NUMERIC_VALUE_RE.test(t)) return null;
    // Leading zero strings like "00123" are codes, not numbers
    if (/^-?0\d+$/.test(t)) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function tryParseSampleTimestamp(v: unknown): number | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.getTime();
  if (typeof v === "string") {
    const t = v.trim();
    if (!t || !ISO_OR_DATE_VALUE_RE.test(t)) return null;
    const ms = Date.parse(t);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

/**
 * Pure helper (also unit-testable without DB): derives rich per-column stats & semantic kinds
 * from schema metadata + sample rows, including untyped TEXT columns from Bronze CSV uploads.
 */
export function profileColumnsFromSampleRows(
  columns: SchemaCol[],
  sampleRows: Record<string, unknown>[],
  totalRows?: number
): VisualDataProfile {
  const detected = detectTableDomain(columns);
  const columnStats: Record<string, ColumnProfileStats> = {};
  const sampleValues: Record<string, string[]> = {};
  let bestMinTs: number | null = null;
  let bestMaxTs: number | null = null;

  for (const col of columns) {
    if (isSystemMetaColumn(col.name)) {
      columnStats[col.name] = { inferredKind: "system" };
      continue;
    }

    let nonNull = 0;
    let numCount = 0;
    let dateCount = 0;
    let numSum = 0;
    let numMin = Infinity;
    let numMax = -Infinity;
    let tsMin = Infinity;
    let tsMax = -Infinity;
    const distinctSet = new Set<string>();
    const samples: string[] = [];

    for (const row of sampleRows) {
      const val = row?.[col.name];
      if (val === null || val === undefined) continue;
      const str = val instanceof Date ? val.toISOString() : String(val).trim();
      if (str === "") continue;

      nonNull++;
      distinctSet.add(str);
      if (samples.length < 5 && str.length <= 48 && !samples.includes(str)) {
        samples.push(str);
      }

      const num = tryParseSampleNumber(val);
      if (num !== null) {
        numCount++;
        numSum += num;
        if (num < numMin) numMin = num;
        if (num > numMax) numMax = num;
      }

      const ts = tryParseSampleTimestamp(val);
      if (ts !== null) {
        dateCount++;
        if (ts < tsMin) tsMin = ts;
        if (ts > tsMax) tsMax = ts;
      }
    }

    const distinctCount = distinctSet.size;
    const distinctRatio = nonNull > 0 ? distinctCount / nonNull : 0;
    const typeIsNumeric = /(int|float|double|numeric|decimal|real|number|serial|hugeint)/i.test(
      col.type || ""
    );
    const typeIsDate = /(date|time)/i.test(col.type || "");
    const valueLooksDate = nonNull >= 3 && dateCount / nonNull >= 0.7;
    const valueLooksNumeric = nonNull >= 3 && numCount / nonNull >= 0.8;

    const isIdByName = isIdentifierOrCodeName(col.name);
    const isTemporalPart = isTemporalPartName(col.name);
    const isDateCol = typeIsDate || valueLooksDate || (isDateLikeColumnName(col.name) && !isTemporalPart && !typeIsNumeric);

    // High-cardinality text/code columns (e.g. LicensePlate, No Chasis, RecordNo) are unique IDs
    const isHighCardId =
      !isDateCol &&
      !isTemporalPart &&
      nonNull >= 15 &&
      distinctRatio >= 0.85 &&
      (!valueLooksNumeric && !typeIsNumeric || isIdByName);

    const isUniqueId = isIdByName || isHighCardId;

    let inferredKind: InferredColumnKind;
    if (isDateCol) {
      inferredKind = "date";
      if (tsMax > tsMin && Number.isFinite(tsMin) && Number.isFinite(tsMax)) {
        if (bestMinTs === null || tsMax - tsMin > (bestMaxTs! - bestMinTs)) {
          bestMinTs = tsMin;
          bestMaxTs = tsMax;
        }
      }
    } else if (isUniqueId) {
      inferredKind = "id";
    } else if (isTemporalPart) {
      inferredKind = "category";
    } else if (typeIsNumeric || valueLooksNumeric) {
      inferredKind = "numeric";
    } else {
      inferredKind = "category";
    }

    const stat: ColumnProfileStats = {
      distinctCount,
      nonNullCount: nonNull,
      distinctRatio: Number(distinctRatio.toFixed(3)),
      isUniqueId,
      inferredKind,
      sampleValues: samples,
    };

    if (inferredKind === "numeric" && numCount > 0) {
      stat.min = numMin;
      stat.max = numMax;
      stat.avg = Number((numSum / numCount).toFixed(4));
    }

    columnStats[col.name] = stat;
    if (inferredKind === "category" && samples.length > 0 && distinctCount <= 50) {
      sampleValues[col.name] = samples;
    }
  }

  let timeSpanHours: number | undefined;
  if (bestMinTs !== null && bestMaxTs !== null && bestMaxTs > bestMinTs) {
    timeSpanHours = (bestMaxTs - bestMinTs) / 3600000;
  }

  return {
    domain: detected.domain,
    totalRows,
    timeSpanHours,
    columnStats,
    sampleValues,
    profiledAt: new Date().toISOString(),
  };
}

/**
 * Shared live data profiler used by both /api/dashboards/ai-generate and
 * /api/dashboards/ai-recommend. Uses a single fast sample query (works with any column names,
 * including spaces & symbols) and caches per layer/table for 5 minutes.
 */
export async function buildLiveVisualProfile(
  layer: string,
  table: string,
  columns: SchemaCol[],
  opts: { skipCache?: boolean } = {}
): Promise<VisualDataProfile> {
  const safeLayer = layer.toLowerCase();
  const safeTable = validateIdentifier(table, "Table name");
  const cacheKey = `${safeLayer}/${safeTable}`;

  if (!opts.skipCache) {
    const hit = profileCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.profile;
    }
  }

  let totalRows: number | undefined;
  let sampleRows: Record<string, unknown>[] = [];

  try {
    const countRows = (await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "${safeLayer}"."${safeTable}"`
    )) as Array<{ cnt: number }>;
    totalRows = Number(countRows[0]?.cnt ?? 0);

    if (totalRows > 0) {
      sampleRows = (await prisma.$queryRawUnsafe(
        `SELECT * FROM "${safeLayer}"."${safeTable}" LIMIT 250`
      )) as Record<string, unknown>[];
    }
  } catch (err) {
    console.warn("[AI-PROFILE] Sampling fallback:", err);
  }

  const profile = profileColumnsFromSampleRows(columns, sampleRows, totalRows);
  profileCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, profile });
  return profile;
}

/**
 * Compact, semantically grouped schema + live stats summary for LLM system prompts.
 */
export function formatProfileForPrompt(
  columns: SchemaCol[],
  profile: VisualDataProfile
): string {
  const dateLines: string[] = [];
  const metricLines: string[] = [];
  const catLines: string[] = [];
  const idLines: string[] = [];

  for (const c of columns) {
    const s = profile.columnStats[c.name];
    if (s?.inferredKind === "system") continue;

    const parts: string[] = [];
    if (typeof s?.distinctCount === "number" && s.distinctCount > 0) {
      parts.push(`${s.distinctCount} unik`);
    }
    if (typeof s?.min === "number" && typeof s?.max === "number") {
      parts.push(`min=${Number(s.min.toFixed(2))}, max=${Number(s.max.toFixed(2))}`);
    }
    if (typeof s?.avg === "number") {
      parts.push(`avg=${Number(s.avg.toFixed(2))}`);
    }
    if (s?.sampleValues && s.sampleValues.length > 0 && s.inferredKind !== "numeric") {
      parts.push(`contoh=[${s.sampleValues.slice(0, 3).join(", ")}]`);
    }
    const desc = `- "${c.name}" (${c.type})${parts.length ? `: ${parts.join(", ")}` : ""}`;

    if (s?.inferredKind === "date") dateLines.push(desc);
    else if (s?.inferredKind === "numeric") metricLines.push(desc);
    else if (s?.inferredKind === "id") idLines.push(`- "${c.name}"`);
    else catLines.push(desc);
  }

  return [
    `Domain terdeteksi: ${profile.domain}`,
    typeof profile.totalRows === "number" ? `Total baris: ${profile.totalRows}` : "",
    typeof profile.timeSpanHours === "number"
      ? `Rentang waktu sampel: ${Math.round(profile.timeSpanHours)} jam`
      : "",
    dateLines.length ? `Kolom Waktu/Tanggal (untuk sumbu X tren):\n${dateLines.join("\n")}` : "",
    metricLines.length
      ? `Kolom Metrik Numerik (layak di-SUM/AVG/MIN/MAX):\n${metricLines.join("\n")}`
      : "Kolom Metrik Numerik: (tidak ada — gunakan aggregation: \"COUNT\" dan yField: \"COUNT(*)\")",
    catLines.length
      ? `Kolom Kategori/Dimensi (layak untuk Bar/Pie/GroupBy):\n${catLines.join("\n")}`
      : "",
    idLines.length
      ? `Kolom ID/Kode Unik (JANGAN di-SUM/AVG dan JANGAN dijadikan sumbu X Bar/Pie):\n${idLines.join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
