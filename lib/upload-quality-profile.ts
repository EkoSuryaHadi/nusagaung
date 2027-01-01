export type InferredColumnType = "numeric" | "date" | "text" | "empty";

export interface ColumnQualityProfile {
  name: string;
  inferredType: InferredColumnType;
  nullCount: number;
  nullPct: number;
  mixedTypeCount: number;
}

export interface UploadQualityProfile {
  score: number;
  grade: "Baik" | "Perlu Dibersihkan" | "Banyak Masalah";
  sampledRows: number;
  columnCount: number;
  duplicateRows: number;
  emptyCellCount: number;
  emptyCellPct: number;
  columnsWithIssues: number;
  columns: ColumnQualityProfile[];
  issues: string[];
}

const MAX_PROFILE_ROWS = 2000;

const DATE_PATTERN =
  /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;

function isEmptyCell(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const trimmed = String(value).trim();
  return trimmed === "" || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "na" || trimmed === "-";
}

function isNumericLike(raw: string): boolean {
  const cleaned = raw
    .trim()
    .replace(/^(?:Rp\.?|IDR|USD|\$)\s*/i, "")
    .replace(/%$/, "")
    .replace(/\s+/g, "");
  if (!cleaned) return false;
  // Support 1,234.56 or 1.234,56 or plain numbers
  const normalized =
    /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  const num = Number(normalized);
  return Number.isFinite(num);
}

function isDateLike(raw: string): boolean {
  const trimmed = raw.trim();
  if (!DATE_PATTERN.test(trimmed)) return false;
  const parsed = Date.parse(trimmed.replace(/\//g, "-"));
  return !Number.isNaN(parsed);
}

/**
 * Computes a fast, deterministic client-side Data Quality Profile over uploaded
 * CSV/Excel rows (capped at 2,000 rows for instant UI feedback).
 */
export function computeUploadQualityProfile(
  headers: string[],
  rows: Record<string, unknown>[]
): UploadQualityProfile {
  const cleanHeaders = headers.filter((h) => String(h ?? "").trim() !== "");
  const sample = rows.slice(0, MAX_PROFILE_ROWS);
  const sampledRows = sample.length;
  const columnCount = cleanHeaders.length;

  if (sampledRows === 0 || columnCount === 0) {
    return {
      score: 100,
      grade: "Baik",
      sampledRows: 0,
      columnCount,
      duplicateRows: 0,
      emptyCellCount: 0,
      emptyCellPct: 0,
      columnsWithIssues: 0,
      columns: [],
      issues: [],
    };
  }

  // Duplicate row detection
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const row of sample) {
    const key = cleanHeaders.map((h) => String(row[h] ?? "").trim()).join("\u001f");
    if (seen.has(key)) {
      duplicateRows++;
    } else {
      seen.add(key);
    }
  }

  let emptyCellCount = 0;
  let totalMixedCells = 0;
  let columnsWithIssues = 0;
  const columns: ColumnQualityProfile[] = [];
  const issues: string[] = [];

  for (const header of cleanHeaders) {
    let nullCount = 0;
    let numericCount = 0;
    let dateCount = 0;
    let textCount = 0;

    for (const row of sample) {
      const val = row[header];
      if (isEmptyCell(val)) {
        nullCount++;
        continue;
      }
      const str = String(val).trim();
      if (isNumericLike(str)) {
        numericCount++;
      } else if (isDateLike(str)) {
        dateCount++;
      } else {
        textCount++;
      }
    }

    emptyCellCount += nullCount;
    const nonNull = sampledRows - nullCount;
    const nullPct = Math.round((nullCount / sampledRows) * 100);

    let inferredType: InferredColumnType = "text";
    let mixedTypeCount = 0;

    if (nonNull === 0) {
      inferredType = "empty";
    } else if (numericCount / nonNull >= 0.7) {
      inferredType = "numeric";
      mixedTypeCount = nonNull - numericCount;
    } else if (dateCount / nonNull >= 0.7) {
      inferredType = "date";
      mixedTypeCount = nonNull - dateCount;
    } else {
      inferredType = "text";
    }

    totalMixedCells += mixedTypeCount;

    const hasColIssue = inferredType === "empty" || nullPct >= 10 || mixedTypeCount > 0;
    if (hasColIssue) columnsWithIssues++;

    columns.push({
      name: header,
      inferredType,
      nullCount,
      nullPct,
      mixedTypeCount,
    });
  }

  if (duplicateRows > 0) {
    issues.push(`${duplicateRows.toLocaleString("id-ID")} baris duplikat terdeteksi`);
  }

  const emptyCols = columns.filter((c) => c.inferredType === "empty");
  if (emptyCols.length > 0) {
    issues.push(
      `${emptyCols.length} kolom sepenuhnya kosong (${emptyCols
        .slice(0, 2)
        .map((c) => `"${c.name}"`)
        .join(", ")})`
    );
  }

  const mixedCols = columns.filter((c) => c.mixedTypeCount > 0);
  for (const col of mixedCols.slice(0, 2)) {
    const targetLabel = col.inferredType === "numeric" ? "angka" : "tanggal";
    issues.push(
      `Kolom "${col.name}" berisi ${col.mixedTypeCount} sel bukan ${targetLabel} (format campuran)`
    );
  }

  const highNullCols = columns
    .filter((c) => c.inferredType !== "empty" && c.nullPct >= 10)
    .sort((a, b) => b.nullPct - a.nullPct);
  for (const col of highNullCols.slice(0, 2)) {
    issues.push(`Kolom "${col.name}" memiliki ${col.nullCount} sel kosong (${col.nullPct}%)`);
  }

  const totalCells = sampledRows * columnCount;
  const emptyCellPct = Math.round((emptyCellCount / totalCells) * 100);

  // Scoring: start at 100, deduct for empty cells (max 40), duplicates (max 30), mixed types (max 30)
  const emptyPenalty = Math.min(40, (emptyCellCount / totalCells) * 80);
  const dupPenalty = Math.min(30, (duplicateRows / sampledRows) * 60);
  const mixedPenalty = Math.min(30, (totalMixedCells / totalCells) * 120);
  const score = Math.max(0, Math.min(100, Math.round(100 - emptyPenalty - dupPenalty - mixedPenalty)));

  const grade: UploadQualityProfile["grade"] =
    score >= 85 ? "Baik" : score >= 60 ? "Perlu Dibersihkan" : "Banyak Masalah";

  return {
    score,
    grade,
    sampledRows,
    columnCount,
    duplicateRows,
    emptyCellCount,
    emptyCellPct,
    columnsWithIssues,
    columns,
    issues: issues.slice(0, 5),
  };
}
