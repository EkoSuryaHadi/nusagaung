/**
 * Jumlah desimal agar label sumbu yang diringkas (mis. "1,27 rb") tidak berulang.
 * Rentang sempit di angka besar, seperti 1.102–1.271, butuh desimal lebih banyak.
 */
export function axisFractionDigits(values: number[]): number {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min;
  if (!Number.isFinite(range) || range <= 0) return 1;
  const top = Math.max(Math.abs(min), Math.abs(max));
  const unit = top >= 1000 ? 1000 ** Math.min(Math.floor(Math.log10(top) / 3), 4) : 1;
  const step = range / 5 / unit;
  return Math.min(Math.max(Math.ceil(-Math.log10(step)), 1), 4);
}
