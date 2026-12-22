"use client";

// ──────────────────────────────────────────────
// Small UI primitives
// ──────────────────────────────────────────────

export function Field({ label, helper, children }: { label: string; helper?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-[#57534A]">{label}</label>
      {children}
      {helper && <p className="text-[10px] text-[#6E685C]">{helper}</p>}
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
        className="rounded border-[#DDD6C7] bg-white text-[#0D5C46] focus:ring-[#0D5C46]/30"
      />
      <span className="text-xs text-[#57534A] group-hover:text-[#1C1B18] transition-colors">{label}</span>
    </label>
  );
}

// ──────────────────────────────────────────────
// Layout — same CSS shared across subcomponents
// ──────────────────────────────────────────────

export const inputClass =
  "w-full px-3 py-2 rounded-lg bg-white border border-[#DDD6C7] text-[#1C1B18] text-xs placeholder:text-[#6E685C] focus:outline-none focus:border-[#0D5C46] transition-colors";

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
        border: 1px solid #DDD6C7;
        color: #1C1B18;
        font-size: 12px;
      }
      .input::placeholder { color: #6E685C; }
      .input:focus { outline: none; border-color: #0D5C46; }
      select.input { appearance: none; }
    `}</style>
  );
}
