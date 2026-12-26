import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { createColumnDetector, normalizeTextColumns, type ColumnKind } from "@/lib/column-normalizer";

export type QualityStatus = "CLEAN" | "WARNING" | "DIRTY";
export type TableDomain = "IOT_TELEMETRY" | "TRANSACTION" | "GENERAL";

export interface QualityIssue {
  column: string;
  severity: "critical" | "warning" | "info";
  code:
    | "NULL_VALUES"
    | "DUPLICATE_KEY"
    | "OUT_OF_RANGE"
    | "STATISTICAL_OUTLIER"
    | "INVALID_TIMESTAMP"
    | "TYPE_CORRUPTION"
    | "EMPTY_TABLE";
  count: number;
  percentage: number;
  message: string;
}

export interface QualityReport {
  status: QualityStatus;
  domain: TableDomain;
  score: number;
  totalRows: number;
  sampledRows: number;
  cleanRowsEstimate: number;
  dirtyRowsEstimate: number;
  // Kept at top-level for backwards compatibility with DataQualityBadge
  completeness: number;
  uniqueness: number;
  consistency: number;
  freshness: number;
  accuracy: number;
  keyColumns: {
    deviceCol?: string;
    timestampCol?: string;
    sensorCols: string[];
  };
  issues: QualityIssue[];
  profiledAt: string;
}

export interface SensorRangeRule {
  label: string;
  min: number;
  max: number;
}

export interface SchemaColumn {
  name: string;
  type: string;
}

const IOT_DEVICE_COL_RE = /(device|sensor|node|machine|meter|unit|asset|gateway|station|tracker|vehicle|plc|edge)_?(id|name|code|key)?$/i;
const TIMESTAMP_COL_RE = /(timestamp|event_time|recorded_at|measured_at|created_at|updated_at|waktu|tgl|tanggal|datetime|time|date|ts)$/i;
const NUMERIC_TYPE_RE = /(int|float|double|numeric|decimal|real|bigint|smallint|serial)/i;
const ERROR_TOKENS = new Set(["err", "error", "n/a", "na", "null", "none", "nan", "inf", "-inf", "undefined", "#n/a", "#value!", "-"]);

const SENSOR_RANGE_RULES: Array<{ pattern: RegExp; rule: SensorRangeRule }> = [
  { pattern: /(temp|suhu|celsius|celcius)/i, rule: { label: "suhu (°C)", min: -80, max: 250 } },
  { pattern: /(humid|kelembap|rh_?pct|\brh\b)/i, rule: { label: "kelembapan (%)", min: 0, max: 100 } },
  // Before the battery rule: "battery_voltage" is a voltage, not a percentage.
  { pattern: /(volt|tegangan)/i, rule: { label: "tegangan (V)", min: 0, max: 50000 } },
  { pattern: /(battery|baterai|batt_?pct|soc)/i, rule: { label: "baterai (%)", min: 0, max: 100 } },
  { pattern: /(ph_?val|\bph\b)/i, rule: { label: "pH", min: 0, max: 14 } },
  { pattern: /(press|tekanan|bar|psi|kpa)/i, rule: { label: "tekanan", min: 0, max: 100000 } },
  { pattern: /(co2|ppm)/i, rule: { label: "CO2 (ppm)", min: 0, max: 100000 } },
  { pattern: /(rssi|signal_?dbm)/i, rule: { label: "RSSI (dBm)", min: -160, max: 20 } },
  { pattern: /(rpm|speed|kecepatan)/i, rule: { label: "kecepatan/RPM", min: 0, max: 100000 } },
];

export const IOT_SENSOR_METRIC_RE =
  /(temp|suhu|humid|kelembap|press|tekanan|volt|tegangan|amp|current|watt|power|rpm|ph|co2|ppm|lux|light|battery|baterai|rssi|signal|vibration|getaran|level|speed|kecepatan|moisture|turbidity|salinity|wind|rain|noise|db)/i;

export const TRANSACTION_COL_RE =
  /(amount|sales|revenue|omzet|price|harga|profit|margin|invoice|order_?id|customer|buyer|payment|discount|subtotal)/i;

export function getSensorRangeRule(colName: string): SensorRangeRule | null {
  for (const item of SENSOR_RANGE_RULES) {
    if (item.pattern.test(colName)) return item.rule;
  }
  return null;
}

const MIN_READINGS_TO_DOUBT_RULE = 20;

/**
 * Finds the sensor range that applies to a column, or null. Ranges assume a unit; when a rule
 * rejects most of a column, the column uses another unit (mV, Kelvin) and its rows are not bad data.
 */
export function createRangeDetector(colName: string): {
  add: (row: Record<string, unknown>) => void;
  finish: () => SensorRangeRule | null;
} {
  const rule = getSensorRangeRule(colName);
  let readings = 0;
  let outside = 0;
  return {
    add(row) {
      const num = rule ? parseNumericValue(row[colName]) : null;
      if (!rule || num === null) return;
      readings++;
      if (num < rule.min || num > rule.max) outside++;
    },
    finish: () => (readings >= MIN_READINGS_TO_DOUBT_RULE && outside > readings / 2 ? null : rule),
  };
}

export function resolveSensorRange(colName: string, rows: Record<string, unknown>[]): SensorRangeRule | null {
  const detector = createRangeDetector(colName);
  rows.forEach(detector.add);
  return detector.finish();
}

export function isNullOrEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "number") return !Number.isFinite(val);
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "nan";
  }
  return false;
}

export function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "bigint") return Number(val);
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed || ERROR_TOKENS.has(trimmed.toLowerCase())) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function isCorruptedNumericToken(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "number") return !Number.isFinite(val);
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed === "") return false;
    if (ERROR_TOKENS.has(trimmed.toLowerCase())) return true;
    return Number.isNaN(Number(trimmed));
  }
  return false;
}

export function parseTimestampMs(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return null;
    // Handle Unix seconds vs milliseconds
    if (val > 1e11) return val;
    if (val > 1e8) return val * 1000;
    return null;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && /^\d+(\.\d+)?$/.test(trimmed)) {
      if (asNum > 1e11) return asNum;
      if (asNum > 1e8) return asNum * 1000;
      return null;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export interface RowRules {
  domain: TableDomain;
  deviceCol?: string;
  timestampCol?: string;
  sensorCols: string[];
  /** Real sensor data: key columns are required and sensor ranges apply. */
  telemetry: boolean;
  /** Whether timestampCol really holds dates */
  checkTimestamp: boolean;
  minValidMs: number;
  maxValidMs: number;
  isNumeric: (col: SchemaColumn) => boolean;
}

/** Recognises numbers and dates stored as text; see normalizeTextColumns. */
export function normalizeRows(columns: SchemaColumn[], rows: Record<string, unknown>[]): {
  columns: SchemaColumn[];
  rows: Record<string, unknown>[];
  kinds: Record<string, ColumnKind>;
} {
  return normalizeTextColumns(columns, rows, expectsTypedValues);
}

const expectsTypedValues = (name: string) =>
  TIMESTAMP_COL_RE.test(name) || IOT_SENSOR_METRIC_RE.test(name) || TRANSACTION_COL_RE.test(name);

/** The same recognition as normalizeRows, for rows that arrive one at a time. */
export function createRowNormalizer(columns: SchemaColumn[]) {
  return createColumnDetector(columns, expectsTypedValues);
}

/** Bookkeeping columns such as _ingested_at say nothing about whether two rows are the same. */
export function rowIdentity(row: Record<string, unknown>, columns: SchemaColumn[], rules: RowRules): string {
  const { telemetry, deviceCol, timestampCol } = rules;
  return telemetry && deviceCol && timestampCol
    ? `${String(row[deviceCol] ?? "")}::${String(row[timestampCol] ?? "")}`
    : JSON.stringify(columns.filter((c) => !c.name.startsWith("_")).map((c) => String(row[c.name] ?? "")));
}

/**
 * Decides which checks a table gets. Column names alone mislead ("Harga Barang" contains "bar",
 * "Customer" is not a number), so numeric and date checks need a matching column type, and
 * sensor rules apply only when numeric sensor readings are present. Expects normalized columns.
 */
export function resolveRowRules(allColumns: SchemaColumn[], nowMs: number): RowRules {
  const columns = allColumns.filter((c) => !c.name.startsWith("_"));
  const detected = detectTableDomain(columns);
  const isNumeric = (col: SchemaColumn) =>
    NUMERIC_TYPE_RE.test(col.type) && col.name !== detected.timestampCol;
  const telemetry =
    detected.domain === "IOT_TELEMETRY" &&
    columns.some((c) => detected.sensorCols.includes(c.name) && !TRANSACTION_COL_RE.test(c.name) && isNumeric(c));
  const timestamp = columns.find((c) => c.name === detected.timestampCol);
  const dayMs = 24 * 60 * 60 * 1000;
  return {
    ...detected,
    telemetry,
    checkTimestamp: Boolean(timestamp && /date|time/i.test(timestamp.type)),
    // Birth dates and due dates are normal in business data; a sensor cannot report from the future.
    minValidMs: Date.UTC(telemetry ? 2000 : 1900, 0, 1),
    maxValidMs: telemetry ? nowMs + dayMs : Date.UTC(2100, 0, 1),
    isNumeric: (col) => isNumeric(col) && !(telemetry && col.name === detected.deviceCol),
  };
}

export function detectTableDomain(columns: SchemaColumn[]): {
  domain: TableDomain;
  deviceCol?: string;
  timestampCol?: string;
  sensorCols: string[];
} {
  // A numeric "Unit" column holds a quantity (units sold), not the name of a machine.
  const deviceCol = columns.find(
    (c) => IOT_DEVICE_COL_RE.test(c.name) && !(/^units?$/i.test(c.name) && NUMERIC_TYPE_RE.test(c.type))
  )?.name;
  const timestampCol = columns.find(
    (c) =>
      TIMESTAMP_COL_RE.test(c.name) ||
      /timestamp|date|time/i.test(c.type)
  )?.name;

  const sensorCols = columns
    .filter((c) => {
      if (c.name === deviceCol || c.name === timestampCol) return false;
      return IOT_SENSOR_METRIC_RE.test(c.name);
    })
    .map((c) => c.name);

  const hasTransactionCols = columns.some((c) => TRANSACTION_COL_RE.test(c.name));
  const hasRealSensor = columns.some(
    (c) => sensorCols.includes(c.name) && !TRANSACTION_COL_RE.test(c.name) && NUMERIC_TYPE_RE.test(c.type)
  );
  // Prices or customers without any measured sensor value means business data, whatever "Unit" suggests.
  if (hasTransactionCols && !hasRealSensor) {
    return { domain: "TRANSACTION", deviceCol, timestampCol, sensorCols };
  }

  if ((deviceCol && (sensorCols.length > 0 || timestampCol)) || sensorCols.length >= 2) {
    return { domain: "IOT_TELEMETRY", deviceCol, timestampCol, sensorCols };
  }
  if (hasTransactionCols) {
    return { domain: "TRANSACTION", deviceCol, timestampCol, sensorCols };
  }
  return { domain: "GENERAL", deviceCol, timestampCol, sensorCols };
}

export function classifyQualityStatus(score: number, hasCritical: boolean): QualityStatus {
  if (hasCritical && score < 95) return score < 70 ? "DIRTY" : "WARNING";
  if (score >= 95 && !hasCritical) return "CLEAN";
  if (score >= 70) return "WARNING";
  return "DIRTY";
}

function round1(n: number): number {
  return Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
}

/**
 * Pure deterministic row profiler (used both by live DB profiler and unit tests).
 */
export function computeQualityReportFromRows(
  rawColumns: SchemaColumn[],
  rawRows: Record<string, unknown>[],
  totalRowsOverride?: number,
  nowMs = Date.now()
): QualityReport {
  const { columns, rows } = normalizeRows(rawColumns, rawRows);
  const totalRows = totalRowsOverride ?? rows.length;
  const sampledRows = rows.length;
  const rules = resolveRowRules(columns, nowMs);
  const { domain, deviceCol, timestampCol, sensorCols, telemetry } = rules;

  if (sampledRows === 0 || columns.length === 0) {
    return {
      status: "DIRTY",
      domain,
      score: 0,
      totalRows,
      sampledRows: 0,
      cleanRowsEstimate: 0,
      dirtyRowsEstimate: totalRows,
      completeness: 0,
      uniqueness: 100,
      consistency: 100,
      freshness: 0,
      accuracy: 0,
      keyColumns: { deviceCol, timestampCol, sensorCols },
      issues: [
        {
          column: "*",
          severity: "critical",
          code: "EMPTY_TABLE",
          count: 0,
          percentage: 100,
          message: "Tabel kosong atau tidak memiliki baris data.",
        },
      ],
      profiledAt: new Date(nowMs).toISOString(),
    };
  }

  const issues: QualityIssue[] = [];
  const dirtyRowIndices = new Set<number>();

  // 1. Completeness (null/empty cells across all columns, weighted heavier on key columns)
  let totalCells = sampledRows * columns.length;
  let nonNullCells = 0;

  for (const col of columns) {
    let nullCount = 0;
    for (let i = 0; i < sampledRows; i++) {
      if (isNullOrEmpty(rows[i][col.name])) {
        nullCount++;
        if (telemetry && (col.name === deviceCol || col.name === timestampCol)) {
          dirtyRowIndices.add(i);
        }
      } else {
        nonNullCells++;
      }
    }
    if (nullCount > 0) {
      const pct = round1((nullCount / sampledRows) * 100);
      const isKey = telemetry && (col.name === deviceCol || col.name === timestampCol);
      if (isKey || pct >= 5) {
        issues.push({
          column: col.name,
          severity: isKey ? "critical" : pct >= 25 ? "warning" : "info",
          code: "NULL_VALUES",
          count: nullCount,
          percentage: pct,
          message: `${nullCount} nilai kosong/NULL (${pct}%) pada kolom ${col.name}${isKey ? " (kolom kunci)" : ""}`,
        });
      }
    }
  }
  const completeness = round1((nonNullCells / Math.max(totalCells, 1)) * 100);

  // 2. Uniqueness (duplicate telemetry key (device_id, timestamp) or full-row duplicates)
  const seenKeys = new Set<string>();
  let duplicateCount = 0;
  const dupKeyLabel = telemetry && deviceCol && timestampCol ? `${deviceCol}, ${timestampCol}` : "seluruh kolom";

  for (let i = 0; i < sampledRows; i++) {
    const r = rows[i];
    const key = rowIdentity(r, columns, rules);
    if (seenKeys.has(key)) {
      duplicateCount++;
      dirtyRowIndices.add(i);
    } else {
      seenKeys.add(key);
    }
  }
  const uniqueness = round1(((sampledRows - duplicateCount) / sampledRows) * 100);
  if (duplicateCount > 0) {
    const pct = round1((duplicateCount / sampledRows) * 100);
    issues.push({
      column: dupKeyLabel,
      severity: pct >= 10 ? "warning" : "info",
      code: "DUPLICATE_KEY",
      count: duplicateCount,
      percentage: pct,
      message: `${duplicateCount} baris duplikat (${pct}%) berdasarkan ${dupKeyLabel}`,
    });
  }

  // 3. Consistency (type corruption on numeric/sensor columns) & 4. Accuracy (sensor range + IQR outliers)
  let numericCheckedCells = 0;
  let corruptedCells = 0;
  let accuracyCheckedCells = 0;
  let invalidRangeCells = 0;

  for (const col of columns) {
    if (!rules.isNumeric(col)) continue;

    const rangeRule = telemetry ? resolveSensorRange(col.name, rows) : null;
    const validNums: number[] = [];
    let corruptCount = 0;
    let outOfRangeCount = 0;

    for (let i = 0; i < sampledRows; i++) {
      const val = rows[i][col.name];
      if (isNullOrEmpty(val)) continue;
      numericCheckedCells++;

      if (isCorruptedNumericToken(val)) {
        corruptCount++;
        corruptedCells++;
        dirtyRowIndices.add(i);
        continue;
      }

      const num = parseNumericValue(val);
      if (num === null) continue;
      accuracyCheckedCells++;

      if (rangeRule && (num < rangeRule.min || num > rangeRule.max)) {
        outOfRangeCount++;
        invalidRangeCells++;
        dirtyRowIndices.add(i);
      } else {
        validNums.push(num);
      }
    }

    if (corruptCount > 0) {
      const pct = round1((corruptCount / sampledRows) * 100);
      issues.push({
        column: col.name,
        severity: "critical",
        code: "TYPE_CORRUPTION",
        count: corruptCount,
        percentage: pct,
        message: `${corruptCount} nilai tidak valid/non-numerik (${pct}%) pada kolom ${col.name}`,
      });
    }

    if (outOfRangeCount > 0 && rangeRule) {
      const pct = round1((outOfRangeCount / sampledRows) * 100);
      issues.push({
        column: col.name,
        severity: pct >= 5 ? "critical" : "warning",
        code: "OUT_OF_RANGE",
        count: outOfRangeCount,
        percentage: pct,
        message: `${outOfRangeCount} nilai ${rangeRule.label} (${pct}%) di luar rentang wajar (${rangeRule.min}..${rangeRule.max})`,
      });
    }

    // Extreme statistical outlier detection (3x IQR) when no hard domain rule caught it
    if (!rangeRule && validNums.length >= 20) {
      const sorted = [...validNums].sort((a, b) => a - b);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      if (iqr > 0) {
        const lower = q1 - 3 * iqr;
        const upper = q3 + 3 * iqr;
        let extremeCount = 0;
        for (let i = 0; i < sampledRows; i++) {
          const num = parseNumericValue(rows[i][col.name]);
          if (num !== null && (num < lower || num > upper)) {
            extremeCount++;
          }
        }
        if (extremeCount > 0) {
          const pct = round1((extremeCount / sampledRows) * 100);
          issues.push({
            column: col.name,
            severity: "info",
            code: "STATISTICAL_OUTLIER",
            count: extremeCount,
            percentage: pct,
            message: `${extremeCount} outlier ekstrem (${pct}%) terdeteksi pada kolom ${col.name}`,
          });
        }
      }
    }
  }

  const consistency =
    numericCheckedCells > 0
      ? round1(((numericCheckedCells - corruptedCells) / numericCheckedCells) * 100)
      : 100;

  const accuracy =
    accuracyCheckedCells > 0
      ? round1(((accuracyCheckedCells - invalidRangeCells) / accuracyCheckedCells) * 100)
      : 100;

  // 5. Freshness & Timestamp Sanity
  let freshness = 100;
  if (timestampCol && rules.checkTimestamp) {
    const { minValidMs, maxValidMs } = rules;
    let invalidTsCount = 0;
    let checkedTs = 0;

    for (let i = 0; i < sampledRows; i++) {
      const raw = rows[i][timestampCol];
      if (isNullOrEmpty(raw)) continue;
      checkedTs++;
      const tsMs = parseTimestampMs(raw);
      if (tsMs === null || tsMs < minValidMs || tsMs > maxValidMs) {
        invalidTsCount++;
        dirtyRowIndices.add(i);
      }
    }

    if (checkedTs > 0) {
      freshness = round1(((checkedTs - invalidTsCount) / checkedTs) * 100);
    }
    if (invalidTsCount > 0) {
      const pct = round1((invalidTsCount / sampledRows) * 100);
      issues.push({
        column: timestampCol,
        severity: "critical",
        code: "INVALID_TIMESTAMP",
        count: invalidTsCount,
        percentage: pct,
        message: `${invalidTsCount} tanggal tidak valid atau di luar rentang wajar pada kolom ${timestampCol}`,
      });
    }
  }

  // Weighted composite score
  const score = round1(
    completeness * 0.25 +
      uniqueness * 0.2 +
      accuracy * 0.25 +
      consistency * 0.15 +
      freshness * 0.15
  );

  const hasCritical = issues.some((i) => i.severity === "critical");
  const status = classifyQualityStatus(score, hasCritical);

  const dirtyRatio = dirtyRowIndices.size / sampledRows;
  const dirtyRowsEstimate = Math.round(totalRows * dirtyRatio);
  const cleanRowsEstimate = Math.max(0, totalRows - dirtyRowsEstimate);

  return {
    status,
    domain,
    score,
    totalRows,
    sampledRows,
    cleanRowsEstimate,
    dirtyRowsEstimate,
    completeness,
    uniqueness,
    consistency,
    freshness,
    accuracy,
    keyColumns: { deviceCol, timestampCol, sensorCols },
    issues,
    profiledAt: new Date(nowMs).toISOString(),
  };
}

/**
 * Profile a live PostgreSQL lakehouse table and persist qualityScore + qualityDetails to LakehouseTable.
 */
export async function profileLakehouseTable(
  rawLayer: string,
  rawTableName: string,
  tenantId?: number | null,
  sampleLimit = 5000
): Promise<QualityReport> {
  const layer = validateLayer(rawLayer);
  const tableName = validateIdentifier(rawTableName, "Table name");
  const layerUpper = layer.toUpperCase();

  // Fetch actual columns from PostgreSQL information_schema
  const colRows = (await prisma.$queryRawUnsafe(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position`,
    layer,
    tableName
  )) as Array<{ column_name: string; data_type: string }>;

  const columns: SchemaColumn[] = colRows.map((c) => ({
    name: c.column_name,
    type: c.data_type,
  }));

  const countRows = (await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS cnt FROM "${layer}"."${tableName}"`
  )) as Array<{ cnt: number }>;
  const totalRows = Number(countRows[0]?.cnt ?? 0);

  const safeLimit = Math.min(Math.max(Math.floor(sampleLimit), 100), 10000);
  const sampleRows =
    totalRows > 0
      ? ((await prisma.$queryRawUnsafe(
          `SELECT * FROM "${layer}"."${tableName}" LIMIT ${safeLimit}`
        )) as Record<string, unknown>[])
      : [];

  const report = computeQualityReportFromRows(columns, sampleRows, totalRows);

  // Persist into LakehouseTable metadata
  await prisma.lakehouseTable.updateMany({
    where: {
      layer: layerUpper,
      tableName,
      ...(tenantId ? { OR: [{ tenantId }, { tenantId: null }] } : {}),
    },
    data: {
      qualityScore: report.score,
      qualityDetails: JSON.stringify(report),
      rowsCount: totalRows,
    },
  });

  return report;
}
