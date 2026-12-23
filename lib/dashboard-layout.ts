/**
 * 12-column grid helpers shared by the AI validator, generator and template binder.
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

export function hasOverlap(items: GridBox[]): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const overlapX = a.gridX < b.gridX + b.gridW && b.gridX < a.gridX + a.gridW;
      const overlapY = a.gridY < b.gridY + b.gridH && b.gridY < a.gridY + a.gridH;
      if (overlapX && overlapY) return true;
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
