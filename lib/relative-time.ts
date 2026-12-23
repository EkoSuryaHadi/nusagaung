/** Waktu relatif dalam bahasa Indonesia, misalnya "4 jam lalu". */
export function timeAgo(date: string | Date | null | undefined, emptyLabel = "Belum pernah"): string {
  if (!date) return emptyLabel;
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return emptyLabel;
  const mins = Math.floor((Date.now() - then) / 60_000);
  if (mins < 1) return "baru saja";
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return new Date(date).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
