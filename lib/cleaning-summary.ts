/** Turns the result of automatic cleaning into sentences a non-technical user understands. */

export interface CleaningSummary {
  table: string;
  totalRows: number;
  cleanRows: number;
  separatedRows: number;
  reasons: string[];
  dateColumns: string[];
  numberColumns: string[];
}

const REASON_TEXT: Record<string, (columns: string) => string> = {
  DUPLICATE_KEY: () => "data ganda",
  NULL_KEY: (c) => `kolom wajib kosong (${c})`,
  INVALID_TIMESTAMP: (c) => `tanggal tidak dikenali (${c})`,
  TYPE_CORRUPTION: (c) => `isi bukan angka (${c})`,
  OUT_OF_RANGE: (c) => `nilai di luar batas wajar (${c})`,
};

/** Reason codes look like "TYPE_CORRUPTION:Harga"; the same problem in several columns is merged. */
export function describeReasons(counts: Record<string, number>): string[] {
  const groups = new Map<string, { count: number; columns: string[] }>();
  for (const [code, count] of Object.entries(counts)) {
    const split = code.indexOf(":");
    const kind = split < 0 ? code : code.slice(0, split);
    const group = groups.get(kind) ?? { count: 0, columns: [] };
    group.count += count;
    if (split >= 0) group.columns.push(code.slice(split + 1));
    groups.set(kind, group);
  }
  return [...groups]
    .sort(([, a], [, b]) => b.count - a.count)
    .map(([kind, { count, columns }]) => {
      const text = REASON_TEXT[kind]?.(columns.join(", ")) ?? "perlu diperiksa";
      return `${count.toLocaleString("id-ID")} ${text}`;
    });
}

/** Reads the `silverPromotion` part of an import response; undefined when cleaning did not run. */
export function toCleaningSummary(promotion: unknown): CleaningSummary | undefined {
  if (!promotion || typeof promotion !== "object") return undefined;
  const p = promotion as Record<string, any>;
  if (!p.promoted || typeof p.targetTable !== "string") return undefined;
  return {
    table: p.targetTable,
    totalRows: Number(p.totalRows) || 0,
    cleanRows: Number(p.cleanRowsCount) || 0,
    separatedRows: Number(p.quarantinedRowsCount) || 0,
    reasons: describeReasons(p.reasonCounts ?? {}),
    dateColumns: p.dateColumns ?? [],
    numberColumns: p.numberColumns ?? [],
  };
}
