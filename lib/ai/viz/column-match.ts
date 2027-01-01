/**
 * Shared column-matching & semantic classification helpers for the AI dashboard pipeline
 * (LLM output validator, offline prompt parser, heuristic generator, template binding).
 */

export interface SchemaCol {
  name: string;
  type: string;
}

export interface ColumnProfileHint {
  distinctCount?: number;
  nonNullCount?: number;
  distinctRatio?: number;
  isUniqueId?: boolean;
  inferredKind?: "numeric" | "date" | "category" | "id" | "system";
}

export function normalizeIdent(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Split snake_case, kebab-case, space-separated, and CamelCase names into lowercase word tokens. */
export function splitColumnTokens(name: string): string[] {
  return String(name ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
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

/** Internal/pipeline bookkeeping columns that should never appear as business metrics or dimensions. */
export function isSystemMetaColumn(name: string): boolean {
  const trimmed = String(name ?? "").trim();
  if (/^_(ingested_at|source_id|batch_id|row_id|quarantine.*|updated_at|created_at)$/i.test(trimmed)) {
    return true;
  }
  // Duplicate pandas/CSV suffix columns like "Aging Inventory.1" or "Unnamed: 0"
  if (/^unnamed[:_ ]*\d*$/i.test(trimmed)) return true;
  return false;
}

/**
 * True for calendar-part columns like SalesYear, PurchaseYear, SalesMonth, Tahun, Bulan, Quarter.
 * These are temporal grouping dimensions, NEVER additive metrics to SUM/AVG!
 */
export function isTemporalPartName(name: string): boolean {
  const tokens = splitColumnTokens(name);
  if (tokens.length === 0) return false;
  const last = tokens[tokens.length - 1];
  // NOTE: plural "days"/"hours"/"minutes" (e.g. AgingDays, DaysInInventory) are durations/metrics, NOT calendar parts!
  if (tokens.includes("days") || tokens.includes("hours") || tokens.includes("minutes") || tokens.includes("aging") || tokens.includes("duration")) {
    return false;
  }
  const partWords = new Set([
    "year",
    "years",
    "tahun",
    "thn",
    "month",
    "months",
    "bulan",
    "bln",
    "quarter",
    "kuartal",
    "triwulan",
    "week",
    "minggu",
    "pekan",
    "weekday",
    "dayofweek",
  ]);
  return partWords.has(last) || (tokens.length === 1 && partWords.has(tokens[0]));
}

/**
 * True for date/timestamp column names (handles snake_case, spaces, and CamelCase like
 * "Purchase Date", "Sales Date", "Sales_Date", "recorded_at", "TransactionDate").
 */
export function isDateLikeColumnName(name: string): boolean {
  if (isSystemMetaColumn(name) || isTemporalPartName(name)) return false;
  const tokens = splitColumnTokens(name);
  if (tokens.length === 0) return false;
  const dateWords = new Set([
    "date",
    "time",
    "timestamp",
    "datetime",
    "tgl",
    "tanggal",
    "waktu",
    "ts",
  ]);
  if (tokens.some((t) => dateWords.has(t))) return true;
  const last = tokens[tokens.length - 1];
  if ((last === "at" || last === "on") && tokens.length >= 2) return true;
  if (tokens.length === 1 && (tokens[0] === "created" || tokens[0] === "recorded")) return true;
  return false;
}

/**
 * True for primary keys, row sequence numbers, document numbers, vehicle plates/chassis,
 * account codes, phone/NIK/UUIDs that must NEVER be summed or used as default Bar/Pie categories.
 */
export function isIdentifierOrCodeName(name: string): boolean {
  const tokens = splitColumnTokens(name);
  if (tokens.length === 0) return false;
  const joined = tokens.join("_");

  if (
    /^(id|uuid|guid|pk|sk|seq|index|idx|no|nomor|row_?no|row_?num|row_?number|record_?no|record_?id|doc_?no|sap_?doc_?no|ref|bank_?ref|account_?no|company_?code|postal_?code|zip_?code|kode_?pos|nik|npwp|phone|no_?hp|no_?telp|telepon|email|license_?plate|plat_?nomor|no_?pol|nopol|no_?chasis|chasis|chassis|vin|no_?mesin|engine_?no|serial_?no|serial_?number|barcode)$/i.test(
      joined
    )
  ) {
    return true;
  }

  // Suffixes like user_id, order_id, invoice_no, sap_docno, branch_code, api_key
  const last = tokens[tokens.length - 1];
  if (
    tokens.length >= 2 &&
    (last === "id" ||
      last === "uuid" ||
      last === "no" ||
      last === "docno" ||
      last === "number" ||
      last === "code" ||
      last === "kode" ||
      last === "key" ||
      last === "ref" ||
      last === "plate" ||
      last === "chasis" ||
      last === "chassis" ||
      last === "vin")
  ) {
    return true;
  }

  // Prefixes like "no_chasis", "no_mesin", "no_invoice", "id_pelanggan"
  const first = tokens[0];
  if (tokens.length >= 2 && (first === "no" || first === "nomor" || first === "id")) {
    return true;
  }

  return false;
}

export function isNumericColumn(col: SchemaCol, rawHint?: ColumnProfileHint | number): boolean {
  const hint = typeof rawHint === "object" && rawHint !== null ? rawHint : undefined;
  if (isSystemMetaColumn(col.name)) return false;
  if (isTemporalPartName(col.name)) return false;
  if (isDateLikeColumnName(col.name)) return false;
  if (isIdentifierOrCodeName(col.name) || hint?.isUniqueId) return false;
  if (hint?.inferredKind) {
    return hint.inferredKind === "numeric";
  }
  if (DATE_TYPE_RE.test(col.type || "")) return false;
  if (NUMERIC_TYPE_RE.test(col.type || "")) return true;

  // Fallback for unprofiled TEXT columns (e.g. Bronze schema without sample rows):
  // recognize unambiguous numeric/measure names while avoiding date/ID collisions.
  const tokens = splitColumnTokens(col.name);
  const measureWords = new Set([
    "amount",
    "revenue",
    "omzet",
    "profit",
    "laba",
    "price",
    "harga",
    "cost",
    "biaya",
    "qty",
    "quantity",
    "total",
    "subtotal",
    "discount",
    "difference",
    "balance",
    "saldo",
    "score",
    "aging",
    "agingdays",
    "days",
    "duration",
    "temperature",
    "temp",
    "suhu",
    "humidity",
    "pressure",
    "voltage",
    "volt",
    "current",
    "watt",
    "power",
    "kwh",
    "energy",
    "rpm",
    "speed",
    "battery",
    "rssi",
    "co2",
    "ph",
    "lux",
  ]);
  // Reject duplicate ".1" or categorical "type_sold" / "sales_channel" / "sales_person"
  if (/\.\d+$/.test(col.name)) return false;
  const nonMeasureQualifiers = new Set([
    "type",
    "tipe",
    "jenis",
    "status",
    "category",
    "kategori",
    "name",
    "nama",
    "person",
    "rep",
    "channel",
    "region",
    "area",
    "zone",
    "brand",
    "model",
    "description",
    "issue",
    "note",
  ]);
  if (tokens.some((t) => nonMeasureQualifiers.has(t))) return false;
  return tokens.some((t) => measureWords.has(t));
}

export function isDateColumn(col: SchemaCol, rawHint?: ColumnProfileHint | number): boolean {
  const hint = typeof rawHint === "object" && rawHint !== null ? rawHint : undefined;
  if (isSystemMetaColumn(col.name)) return false;
  if (isTemporalPartName(col.name)) return false;
  if (hint?.inferredKind) {
    return hint.inferredKind === "date";
  }
  if (DATE_TYPE_RE.test(col.type || "")) return true;
  return isDateLikeColumnName(col.name) && !NUMERIC_TYPE_RE.test(col.type || "");
}

export function isCategoryColumn(col: SchemaCol, rawHint?: ColumnProfileHint | number): boolean {
  const hint = typeof rawHint === "object" && rawHint !== null ? rawHint : undefined;
  if (isSystemMetaColumn(col.name)) return false;
  if (isDateColumn(col, hint)) return false;
  if (isNumericColumn(col, hint)) return false;
  if (isIdentifierOrCodeName(col.name) || hint?.isUniqueId || hint?.inferredKind === "id") {
    return false;
  }
  return true;
}

/**
 * Rank business category columns from best to worst for Bar/Pie charts:
 * prefers clean low-to-medium cardinality dimensions (2..35 distinct values)
 * and penalizes derived `*_from_*`, duplicate `.1`, description/free-text, or temporal-part columns.
 */
export function rankCategoryColumns(
  columns: SchemaCol[],
  statsMap?: Record<string, ColumnProfileHint>
): SchemaCol[] {
  const candidates = columns.filter((c) => isCategoryColumn(c, statsMap?.[c.name]));

  const scoreCol = (c: SchemaCol): number => {
    let score = 50;
    const hint = statsMap?.[c.name];
    const lower = c.name.toLowerCase();

    if (/\.\d+$/.test(c.name)) score -= 40;
    if (/_from_/i.test(c.name)) score -= 25;
    if (/description|deskripsi|note|catatan|remark|comment|alamat|address/i.test(lower)) {
      score -= 35;
    }
    if (isTemporalPartName(c.name)) score -= 15;

    // Strong business dimension names
    if (
      /\b(brand|merek|category|kategori|status|region|wilayah|provinsi|city|kota|segment|segmen|unit[ _]?type|type|tipe|jenis|vendor|department|divisi|channel|payment)\b/i.test(
        c.name.replace(/_/g, " ")
      )
    ) {
      score += 25;
    }
    if (/\b(model|product|produk|store|cabang)\b/i.test(c.name.replace(/_/g, " "))) {
      score += 15;
    }

    const d = hint?.distinctCount;
    if (typeof d === "number" && d > 0) {
      if (d >= 2 && d <= 12) score += 30;
      else if (d >= 13 && d <= 35) score += 18;
      else if (d === 1) score -= 30;
      else if (d > 80) score -= 35;
    }
    return score;
  };

  return [...candidates].sort((a, b) => scoreCol(b) - scoreCol(a));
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
