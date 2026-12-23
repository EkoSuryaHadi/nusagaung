import type { ReactNode } from "react";

/** Judul halaman: satu ukuran, satu jarak, satu posisi tombol. */
export default function PageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            className="m-0"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3vw, 32px)",
              fontWeight: 500,
              lineHeight: 1.2,
              color: "var(--text-primary)",
            }}
          >
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="mt-1.5 mb-0 text-sm max-w-3xl" style={{ color: "var(--text-secondary)" }}>
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
