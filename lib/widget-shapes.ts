/**
 * Pure (client-safe) helpers that shape data for the analytic widgets.
 * Shared by the SQL builder and the renderer so both agree on bucket order.
 */

export const DEFAULT_BUCKET_EDGES = "30,60,90";
export const MAX_BUCKET_EDGES = 12;

export function parseBucketEdges(raw?: string): number[] {
  const source = typeof raw === "string" && raw.trim() !== "" ? raw : DEFAULT_BUCKET_EDGES;
  const edges = source
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const unique = Array.from(new Set(edges)).sort((a, b) => a - b);
  if (unique.length === 0) return parseBucketEdges(DEFAULT_BUCKET_EDGES);
  return unique.slice(0, MAX_BUCKET_EDGES);
}

export function bucketLabels(edges: number[]): string[] {
  const fmt = (n: number) => n.toLocaleString("id-ID");
  return [
    `≤${fmt(edges[0])}`,
    ...edges.slice(1).map((edge, i) => `>${fmt(edges[i])}–${fmt(edge)}`),
    `>${fmt(edges[edges.length - 1])}`,
  ];
}

/** Turns `{ bucket, value }` rows into a complete series, including empty buckets. */
export function fillHistogram(
  rows: Record<string, unknown>[],
  rawEdges?: string
): { name: string; value: number }[] {
  const edges = parseBucketEdges(rawEdges);
  const counts = new Map(rows.map((r) => [Number(r.bucket), Number(r.value) || 0]));
  return bucketLabels(edges).map((name, i) => ({ name, value: counts.get(i) ?? 0 }));
}

export const TREEMAP_MAX_ITEMS = 100;
export const TREEMAP_OTHER_LABEL = "Lainnya";

export type TreemapLeaf = {
  name: string;
  value: number;
  fill: string;
};

export type TreemapItem = TreemapLeaf | { name: string; children: TreemapLeaf[] };

/** One level (category) or two (category, then sub-category). One colour per category. */
export function buildTreemap(
  rows: Record<string, unknown>[],
  groupField: string,
  subField: string,
  colors: string[]
): TreemapItem[] {
  const groups = new Map<string, { name: string; value: number }[]>();
  for (const r of rows) {
    const value = Number(r.value);
    if (!(groupField in r) || !Number.isFinite(value) || value <= 0) continue;
    const group = r[groupField] == null ? "—" : String(r[groupField]);
    const sub = subField && subField in r ? (r[subField] == null ? "—" : String(r[subField])) : "";
    const leaves = groups.get(group) ?? [];
    leaves.push({ name: sub ? `${group} · ${sub}` : group, value });
    groups.set(group, leaves);
  }

  return [...groups.entries()].map(([name, leaves], i) => {
    const fill = colors[i % colors.length];
    const children = leaves.map((leaf) => ({ ...leaf, fill }));
    return subField ? { name, children } : children[0];
  });
}

export const BOXPLOT_MAX_GROUPS = 30;

export interface BoxplotGroup {
  name: string;
  /** [lower whisker, Q1, median, Q3, upper whisker] */
  stats: [number, number, number, number, number];
  count: number;
  outliers: number;
}

export function parseBoxplot(rows: Record<string, unknown>[], categoryField: string): BoxplotGroup[] {
  return rows.flatMap((r) => {
    const stats = [r.low, r.q1, r.median, r.q3, r.high];
    if (!(categoryField in r) || stats.some((v) => v == null || !Number.isFinite(Number(v)))) return [];
    return [
      {
        name: String(r[categoryField]),
        stats: stats.map(Number) as BoxplotGroup["stats"],
        count: Number(r.total) || 0,
        outliers: Number(r.outliers) || 0,
      },
    ];
  });
}

export interface PeriodDelta {
  current: { period: string; value: number };
  previous: { period: string; value: number } | null;
  /** null when there is no earlier period or the earlier value is zero */
  deltaPct: number | null;
  series: number[];
}

export function summarizePeriods(rows: Record<string, unknown>[]): PeriodDelta | null {
  const points = rows
    .filter((r) => r.period != null && r.value != null && Number.isFinite(Number(r.value)))
    .map((r) => ({ period: String(r.period), value: Number(r.value) }));
  if (points.length === 0) return null;
  const current = points[points.length - 1];
  const previous = points.length > 1 ? points[points.length - 2] : null;
  return {
    current,
    previous,
    deltaPct:
      previous && previous.value !== 0
        ? ((current.value - previous.value) / Math.abs(previous.value)) * 100
        : null,
    series: points.map((p) => p.value),
  };
}

export interface PivotMatrix {
  rowKeys: string[];
  colKeys: string[];
  cells: Map<string, number>;
  min: number;
  max: number;
}

export const pivotCellKey = (row: string, col: string) => JSON.stringify([row, col]);

export function buildPivot(
  rows: Record<string, unknown>[],
  rowField: string,
  colField: string
): PivotMatrix {
  const rowKeys = new Set<string>();
  const colKeys = new Set<string>();
  const cells = new Map<string, number>();
  let min = Infinity;
  let max = -Infinity;

  for (const r of rows) {
    if (!(rowField in r) || !(colField in r)) continue;
    const row = r[rowField] == null ? "—" : String(r[rowField]);
    const col = r[colField] == null ? "—" : String(r[colField]);
    rowKeys.add(row);
    colKeys.add(col);
    if (r.value == null || !Number.isFinite(Number(r.value))) continue;
    const value = Number(r.value);
    cells.set(pivotCellKey(row, col), value);
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  return { rowKeys: [...rowKeys], colKeys: [...colKeys], cells, min, max };
}

export interface WaterfallStep {
  name: string;
  delta: number;
  /** [bottom, top] of the floating bar */
  range: [number, number];
  kind: "up" | "down" | "total";
}

export function buildWaterfall(steps: { name: string; delta: number }[]): WaterfallStep[] {
  let running = 0;
  const out: WaterfallStep[] = steps.map(({ name, delta }) => {
    const start = running;
    running += delta;
    return {
      name,
      delta,
      range: [Math.min(start, running), Math.max(start, running)],
      kind: delta >= 0 ? "up" : "down",
    };
  });
  if (out.length > 0) {
    out.push({
      name: "Total",
      delta: running,
      range: [Math.min(0, running), Math.max(0, running)],
      kind: "total",
    });
  }
  return out;
}
