/**
 * Shared column-matching helpers for the AI dashboard pipeline
 * (LLM output validator, offline prompt parser, template binding).
 */

export interface SchemaCol {
  name: string;
  type: string;
}

export function normalizeIdent(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      diagonal = temp;
    }
  }
  return prev[b.length];
}

export function isCountToken(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toUpperCase().replace(/\s+/g, "");
  return normalized === "*" || normalized === "COUNT(*)" || normalized === "COUNT";
}

const NUMERIC_TYPE_RE = /(int|float|double|numeric|decimal|real|number|serial|hugeint)/i;
const DATE_TYPE_RE = /(date|time)/i;
const DATE_NAME_RE =
  /(^|_)(date|time|timestamp|datetime|tgl|tanggal|waktu|bulan|tahun|created|recorded|measured|ts)(_|$)|_at$|_ts$/i;

export function isNumericColumn(col: SchemaCol): boolean {
  return NUMERIC_TYPE_RE.test(col.type || "");
}

export function isDateColumn(col: SchemaCol): boolean {
  if (DATE_TYPE_RE.test(col.type || "")) return true;
  return DATE_NAME_RE.test(col.name) && !isNumericColumn(col);
}

export function isCategoryColumn(col: SchemaCol): boolean {
  return !isNumericColumn(col) && !isDateColumn(col);
}

/**
 * Resolve a (possibly hallucinated / differently cased) column name
 * against the real schema. Returns null if nothing is close enough.
 */
export function resolveColumn(
  rawName: unknown,
  columns: SchemaCol[],
  opts: { maxDistance?: number } = {}
): SchemaCol | null {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;

  const exact = columns.find((c) => c.name === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const ci = columns.find((c) => c.name.toLowerCase() === lower);
  if (ci) return ci;

  const norm = normalizeIdent(trimmed);
  if (!norm) return null;
  const normMatch = columns.find((c) => normalizeIdent(c.name) === norm);
  if (normMatch) return normMatch;

  const maxDist = opts.maxDistance ?? (norm.length >= 8 ? 2 : norm.length >= 5 ? 1 : 0);
  if (maxDist <= 0) return null;

  let best: SchemaCol | null = null;
  let bestDist = Infinity;
  for (const c of columns) {
    const d = levenshtein(norm, normalizeIdent(c.name));
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best && bestDist <= maxDist ? best : null;
}
