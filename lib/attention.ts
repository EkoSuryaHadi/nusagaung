/** Hal yang perlu ditangani pengguna, diurutkan dari yang paling mendesak. */
export interface AttentionItem {
  id: string;
  severity: "danger" | "warning";
  title: string;
  detail: string;
  href: string;
  action: string;
}

interface AttentionInput {
  pipelines: { id: number; name: string; runs: { status: string; errorMessage: string | null }[] }[];
  sources: { id: number; name: string }[];
  tables: { layer: string; tableName: string; displayName: string; qualityScore: number | null; qualityDetails: string | null }[];
}

/** Di bawah nilai ini DataQualityBadge menyebut tabel "Kotor". */
export const QUALITY_DIRTY = 70;
/** Di bawah nilai ini DataQualityBadge menyebut tabel "Perlu Bersihkan". */
export const QUALITY_CLEAN = 95;

export function buildAttention({ pipelines, sources, tables }: AttentionInput): AttentionItem[] {
  const failed: AttentionItem[] = pipelines
    .filter((p) => p.runs[0]?.status === "FAILED")
    .map((p) => ({
      id: `pipeline-${p.id}`,
      severity: "danger",
      title: `Pipeline “${p.name}” gagal`,
      detail: p.runs[0].errorMessage?.split("\n")[0].slice(0, 160) || "Buka riwayat eksekusi untuk melihat penyebabnya.",
      href: `/pipelines/${p.id}`,
      action: "Lihat log",
    }));

  const broken: AttentionItem[] = sources.map((s) => ({
    id: `source-${s.id}`,
    severity: "danger",
    title: `Sumber data “${s.name}” bermasalah`,
    detail: "Sinkronisasi terakhir tidak berhasil.",
    href: `/sources/${s.id}`,
    action: "Periksa sumber",
  }));

  // Skor bawaan 100 tanpa detail berarti belum diaudit, jadi tidak dinilai di sini.
  const dirty: AttentionItem[] = tables
    .filter((t) => t.qualityDetails && t.qualityScore != null && t.qualityScore < QUALITY_CLEAN)
    .sort((a, b) => a.qualityScore! - b.qualityScore!)
    .map((t) => ({
      id: `table-${t.layer}-${t.tableName}`,
      severity: t.qualityScore! < QUALITY_DIRTY ? "danger" : "warning",
      title: `Kualitas “${t.displayName}” ${t.qualityScore!.toLocaleString("id-ID", { maximumFractionDigits: 1 })} dari 100`,
      detail: `${t.layer.toLowerCase()}.${t.tableName}`,
      href: `/lakehouse/${t.layer.toLowerCase()}/${encodeURIComponent(t.tableName)}`,
      action: "Periksa tabel",
    }));

  return [...failed, ...broken, ...dirty].sort(
    (a, b) => Number(b.severity === "danger") - Number(a.severity === "danger")
  );
}
