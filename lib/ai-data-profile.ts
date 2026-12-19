import { prisma } from "@/lib/prisma";
import { validateIdentifier } from "@/lib/queryGuard";
import { detectTableDomain, type TableDomain } from "@/lib/data-quality";
import { isCategoryColumn, isNumericColumn, type SchemaCol } from "@/lib/ai-column-match";

export interface ColumnProfileStats {
  distinctCount?: number;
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

/**
 * Shared live data profiler used by both /api/dashboards/ai-generate and
 * /api/dashboards/ai-recommend. Cached in memory per layer/table for 5 minutes.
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

  const detected = detectTableDomain(columns);
  const profile: VisualDataProfile = {
    domain: detected.domain,
    columnStats: {},
    sampleValues: {},
    profiledAt: new Date().toISOString(),
  };

  try {
    const countRows = (await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "${safeLayer}"."${safeTable}"`
    )) as Array<{ cnt: number }>;
    profile.totalRows = Number(countRows[0]?.cnt ?? 0);

    // Time span in hours for automatic minute/hour/day/month granularity
    if (detected.timestampCol) {
      try {
        const tsCol = validateIdentifier(detected.timestampCol, "Timestamp column");
        const tsRows = (await prisma.$queryRawUnsafe(
          `SELECT EXTRACT(EPOCH FROM (MAX("${tsCol}"::timestamp) - MIN("${tsCol}"::timestamp))) / 3600.0 AS span_hours
           FROM "${safeLayer}"."${safeTable}"
           WHERE "${tsCol}" IS NOT NULL`
        )) as Array<{ span_hours: number | null }>;
        const span = Number(tsRows[0]?.span_hours);
        if (Number.isFinite(span) && span > 0) {
          profile.timeSpanHours = span;
        }
      } catch {
        // Column may contain non-castable strings
      }
    }

    // Profile up to 6 category columns (distinct count + up to 5 sample values for prompt filter matching)
    const catCols = columns.filter(isCategoryColumn).slice(0, 6);
    for (const c of catCols) {
      try {
        const colName = validateIdentifier(c.name, "Category column");
        const distRows = (await prisma.$queryRawUnsafe(
          `SELECT COUNT(DISTINCT "${colName}")::int AS cnt FROM (
             SELECT "${colName}" FROM "${safeLayer}"."${safeTable}" LIMIT 5000
           ) _s`
        )) as Array<{ cnt: number }>;
        const distinctCount = Number(distRows[0]?.cnt ?? 0);

        const sampleRows = (await prisma.$queryRawUnsafe(
          `SELECT DISTINCT "${colName}"::text AS val FROM (
             SELECT "${colName}" FROM "${safeLayer}"."${safeTable}" WHERE "${colName}" IS NOT NULL LIMIT 2000
           ) _s LIMIT 5`
        )) as Array<{ val: string | null }>;
        const samples = sampleRows
          .map((r) => (typeof r.val === "string" ? r.val.trim() : ""))
          .filter((v) => v.length > 0 && v.length <= 40);

        profile.columnStats[c.name] = { distinctCount, sampleValues: samples };
        if (samples.length > 0 && distinctCount <= 50) {
          profile.sampleValues[c.name] = samples;
        }
      } catch {
        // Ignore individual column failures
      }
    }

    // Profile up to 6 numeric columns (min / max / avg)
    const numCols = columns.filter(isNumericColumn).slice(0, 6);
    for (const c of numCols) {
      try {
        const colName = validateIdentifier(c.name, "Numeric column");
        const statRows = (await prisma.$queryRawUnsafe(
          `SELECT MIN("${colName}"::double precision) AS mn,
                  MAX("${colName}"::double precision) AS mx,
                  AVG("${colName}"::double precision) AS av
           FROM (
             SELECT "${colName}" FROM "${safeLayer}"."${safeTable}" WHERE "${colName}" IS NOT NULL LIMIT 5000
           ) _s`
        )) as Array<{ mn: number | null; mx: number | null; av: number | null }>;
        if (statRows[0]) {
          profile.columnStats[c.name] = {
            ...profile.columnStats[c.name],
            min: statRows[0].mn !== null ? Number(statRows[0].mn) : undefined,
            max: statRows[0].mx !== null ? Number(statRows[0].mx) : undefined,
            avg: statRows[0].av !== null ? Number(statRows[0].av) : undefined,
          };
        }
      } catch {
        // Ignore individual column failures
      }
    }
  } catch (err) {
    console.warn("[AI-PROFILE] Sampling fallback:", err);
  }

  profileCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, profile });
  return profile;
}

/**
 * Compact schema + live stats summary for LLM system prompts.
 */
export function formatProfileForPrompt(
  columns: SchemaCol[],
  profile: VisualDataProfile
): string {
  const lines = columns.map((c) => {
    const s = profile.columnStats[c.name];
    if (!s) return `- ${c.name} (${c.type})`;
    const parts: string[] = [];
    if (typeof s.distinctCount === "number") parts.push(`${s.distinctCount} unik`);
    if (typeof s.min === "number" && typeof s.max === "number") {
      parts.push(`min=${Number(s.min.toFixed(2))}, max=${Number(s.max.toFixed(2))}`);
    }
    if (typeof s.avg === "number") parts.push(`avg=${Number(s.avg.toFixed(2))}`);
    if (s.sampleValues && s.sampleValues.length > 0) {
      parts.push(`contoh=[${s.sampleValues.slice(0, 3).join(", ")}]`);
    }
    return `- ${c.name} (${c.type})${parts.length ? `: ${parts.join(", ")}` : ""}`;
  });
  return [
    `Domain terdeteksi: ${profile.domain}`,
    typeof profile.totalRows === "number" ? `Total baris: ${profile.totalRows}` : "",
    typeof profile.timeSpanHours === "number"
      ? `Rentang waktu: ${Math.round(profile.timeSpanHours)} jam`
      : "",
    "Kolom:",
    ...lines,
  ]
    .filter(Boolean)
    .join("\n");
}
