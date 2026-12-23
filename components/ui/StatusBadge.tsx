type Tone = "success" | "warning" | "danger" | "neutral" | "info";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Aktif", tone: "success" },
  DRAFT: { label: "Draf", tone: "neutral" },
  PAUSED: { label: "Dijeda", tone: "warning" },
  SUCCESS: { label: "Berhasil", tone: "success" },
  FAILED: { label: "Gagal", tone: "danger" },
  ERROR: { label: "Galat", tone: "danger" },
  RUNNING: { label: "Berjalan", tone: "info" },
  PENDING: { label: "Menunggu", tone: "info" },
};

const TONES: Record<Tone, { background: string; color: string; borderColor: string }> = {
  success: { background: "var(--emerald-tint)", color: "var(--emerald-700)", borderColor: "var(--emerald-border)" },
  warning: { background: "var(--gold-tint)", color: "var(--gold-700)", borderColor: "var(--gold-border)" },
  danger: { background: "var(--danger-tint)", color: "var(--danger-700)", borderColor: "var(--danger-border)" },
  info: { background: "var(--silver-tint)", color: "var(--silver-700)", borderColor: "var(--silver-border)" },
  neutral: { background: "var(--bg-subtle)", color: "var(--text-secondary)", borderColor: "var(--border-default)" },
};

export function statusLabel(status: string | null | undefined): string {
  if (!status) return "Tidak diketahui";
  return STATUS[status.toUpperCase()]?.label ?? status;
}

/** Satu tampilan untuk semua status, supaya warna dan istilahnya sama di setiap halaman. */
export default function StatusBadge({ status }: { status: string | null | undefined }) {
  const tone = (status && STATUS[status.toUpperCase()]?.tone) || "neutral";
  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap"
      style={TONES[tone]}
    >
      {statusLabel(status)}
    </span>
  );
}
