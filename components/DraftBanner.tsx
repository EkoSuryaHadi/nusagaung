/** Offers a stored draft; nothing is applied until the user chooses. */
export default function DraftBanner({
  savedAt,
  onRestore,
  onDiscard,
  note,
  className = "border-b",
}: {
  savedAt: number;
  onRestore: () => void;
  onDiscard: () => void;
  note?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`shrink-0 flex flex-wrap items-center gap-3 px-4 py-2 bg-[#FDF6E3] border-[#EAD9A8] text-xs text-[#1C1B18] ${className}`}
    >
      <span className="flex-1 min-w-[200px]">
        Ada draft belum disimpan dari {new Date(savedAt).toLocaleString("id-ID")}.{note ? ` ${note}` : ""}
      </span>
      <button type="button" onClick={onRestore} className="px-3 py-2 rounded-lg bg-[#0D5C46] text-white font-semibold cursor-pointer">
        Lanjutkan draft
      </button>
      <button type="button" onClick={onDiscard} className="px-3 py-2 rounded-lg border border-[#DDD6C7] bg-white text-[#57534A] cursor-pointer">
        Buang
      </button>
    </div>
  );
}
