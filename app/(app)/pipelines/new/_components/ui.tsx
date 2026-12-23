"use client";

// ──────────────────────────────────────────────
// Small UI primitives
// ──────────────────────────────────────────────

export function Field({ label, helper, children }: { label: string; helper?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-(--text-secondary)">{label}</label>
      {children}
      {helper && <p className="text-xs text-(--text-muted)">{helper}</p>}
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer group">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="rounded border-(--border-default) bg-white text-(--emerald-700) focus:ring-(--emerald-700)/30"
      />
      <span className="text-xs text-(--text-secondary) group-hover:text-(--text-primary) transition-colors">{label}</span>
    </label>
  );
}

// ──────────────────────────────────────────────
// Layout — same CSS shared across subcomponents
// ──────────────────────────────────────────────

export const inputClass =
  "w-full px-3 py-2 rounded-lg bg-white border border-(--border-default) text-(--text-primary) text-xs placeholder:text-(--text-muted) focus:outline-none focus:border-(--emerald-700) transition-colors";

/* inject a scoped style block for the input class used throughout */
export function Styles() {
  return (
    <style>{`
      @keyframes fadeIn {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .input {
        width: 100%;
        padding: 8px 12px;
        border-radius: 8px;
        background: #FFFFFF;
        border: 1px solid var(--border-default);
        color: var(--text-primary);
        font-size: 12px;
      }
      .input::placeholder { color: var(--text-muted); }
      .input:focus { outline: none; border-color: var(--emerald-700); }
      select.input { appearance: none; }
    `}</style>
  );
}
