/**
 * 12-column grid helpers shared by the AI validator, generator, builder UI, and template binder.
 */

export interface GridBox {
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

export const GRID_COLUMNS = 12;

function toInt(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function clampGridBox<T extends GridBox>(item: T): T {
  const w = Math.min(GRID_COLUMNS, Math.max(2, toInt(item.gridW, 4)));
  const h = Math.min(12, Math.max(2, toInt(item.gridH, 3)));
  const x = Math.min(GRID_COLUMNS - w, Math.max(0, toInt(item.gridX, 0)));
  const y = Math.max(0, toInt(item.gridY, 0));
  return { ...item, gridX: x, gridY: y, gridW: w, gridH: h };
}

export function boxesOverlap(a: GridBox, b: GridBox): boolean {
  const overlapX = a.gridX < b.gridX + b.gridW && b.gridX < a.gridX + a.gridW;
  const overlapY = a.gridY < b.gridY + b.gridH && b.gridY < a.gridY + a.gridH;
  return overlapX && overlapY;
}

export function hasOverlap(items: GridBox[]): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (boxesOverlap(items[i], items[j])) return true;
    }
  }
  return false;
}

/**
 * Re-flow items left-to-right, top-to-bottom, keeping their order and size.
 */
export function flowLayout<T extends GridBox>(items: T[]): T[] {
  let cursorX = 0;
  let rowY = 0;
  let rowH = 0;
  return items.map((raw) => {
    const item = clampGridBox(raw);
    if (cursorX + item.gridW > GRID_COLUMNS) {
      rowY += rowH;
      cursorX = 0;
      rowH = 0;
    }
    const placed = { ...item, gridX: cursorX, gridY: rowY };
    cursorX += item.gridW;
    rowH = Math.max(rowH, item.gridH);
    return placed;
  });
}

/**
 * Clamp every box; if anything overlaps afterwards, re-flow the whole layout
 * in reading order (top-to-bottom, left-to-right of the original positions).
 */
export function normalizeLayout<T extends GridBox>(items: T[]): T[] {
  const clamped = items.map((i) => clampGridBox(i));
  if (!hasOverlap(clamped)) return clamped;
  const ordered = [...clamped].sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX);
  return flowLayout(ordered);
}

/**
 * Find the first non-overlapping (gridX, gridY) slot on the 12-column canvas where `next` fits.
 * Used when clicking "+ Tambah" in AI Visual Advisor so widgets sit side-by-side instead of
 * stacking every widget vertically at gridX = 0.
 */
export function packWidgetIntoGrid<T extends GridBox>(existing: GridBox[], next: T): T {
  const normalizedExisting = existing.map((e) => clampGridBox(e));
  const box = clampGridBox(next);
  const maxY = normalizedExisting.reduce((m, item) => Math.max(m, item.gridY + item.gridH), 0);

  for (let y = 0; y <= maxY; y++) {
    for (let x = 0; x <= GRID_COLUMNS - box.gridW; x++) {
      const candidate = { ...box, gridX: x, gridY: y };
      if (!normalizedExisting.some((e) => boxesOverlap(e, candidate))) {
        return candidate;
      }
    }
  }

  return { ...box, gridX: 0, gridY: maxY };
}

/**
 * Packs a list of dashboard widgets into clean, full-width 12-column rows:
 * - Small header widgets (KPI / short TEXT with gridH <= 2) are placed on the top row(s)
 *   and stretched evenly so the row sums to 12 columns.
 * - Chart & Table widgets are flowed into rows below and stretched to fill all 12 columns
 *   so no row leaves an awkward empty gap on the right.
 */
export function packDashboardRows<T extends GridBox & { type?: string }>(items: T[]): T[] {
  if (items.length === 0) return [];
  if (items.length === 1) {
    const first = clampGridBox(items[0]);
    return [{ ...first, gridX: 0, gridY: 0, gridW: GRID_COLUMNS }];
  }

  const flowed = flowLayout(items);

  // Group by row gridY
  const rowsMap = new Map<number, T[]>();
  for (const item of flowed) {
    const list = rowsMap.get(item.gridY) || [];
    list.push(item);
    rowsMap.set(item.gridY, list);
  }

  const result: T[] = [];
  let currentY = 0;

  for (const rowItems of rowsMap.values()) {
    const count = rowItems.length;
    const rowMaxH = rowItems.reduce((m, r) => Math.max(m, r.gridH), 2);
    const allCompact = rowItems.every((r) => r.type === "KPI" || r.gridH <= 2);

    if (allCompact && count >= 1 && count <= 4) {
      // Evenly distribute 12 columns across 1..4 KPI/header cards (12, 6+6, 4+4+4, 3+3+3+3)
      const baseW = Math.floor(GRID_COLUMNS / count);
      let x = 0;
      rowItems.forEach((item, idx) => {
        const w = idx === count - 1 ? GRID_COLUMNS - x : baseW;
        result.push({ ...item, gridX: x, gridY: currentY, gridW: w, gridH: rowMaxH });
        x += w;
      });
    } else {
      const totalW = rowItems.reduce((s, r) => s + r.gridW, 0);
      const deficit = GRID_COLUMNS - totalW;
      let x = 0;
      rowItems.forEach((item, idx) => {
        const w = idx === count - 1 ? item.gridW + Math.max(0, deficit) : item.gridW;
        result.push({ ...item, gridX: x, gridY: currentY, gridW: w, gridH: rowMaxH });
        x += w;
      });
    }
    currentY += rowMaxH;
  }

  return result;
}
