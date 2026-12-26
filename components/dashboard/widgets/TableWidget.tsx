"use client";

import { useMemo, useState } from "react";
import { Search, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { isSystemMetaColumn } from "@/lib/ai-column-match";
import { formatTooltipValue, type WidgetProps } from "./shared";

const FULL_TABLE_ROWS_PER_PAGE = 15;
const COMPACT_TABLE_MAX_ROWS = 8;

const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Dates arrive as "2025-01-01T00:00:00.000Z"; show "1 Jan 2025", with the time only when there is one. */
export function formatTableCell(val: unknown): string {
  if (typeof val === "string" && ISO_INSTANT_RE.test(val)) {
    const date = new Date(val);
    if (!Number.isNaN(date.getTime())) {
      const day = date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const time = val.slice(11, 19);
      return time === "00:00:00" ? day : `${day} ${time}`;
    }
  }
  return formatTooltipValue(val);
}

/** Bookkeeping columns such as _source_id mean nothing to a reader, unless there is nothing else. */
export function visibleTableColumns(row: Record<string, unknown> | undefined): string[] {
  const all = row ? Object.keys(row) : [];
  const own = all.filter((c) => !(c.startsWith("_") && isSystemMetaColumn(c)));
  return own.length > 0 ? own : all;
}

function WidgetTableBody({
  rows,
  compact,
}: {
  rows: Record<string, unknown>[];
  compact: boolean;
}) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | null>(null);
  const [page, setPage] = useState(1);

  const columns = useMemo(
    () => visibleTableColumns(rows[0]),
    [rows]
  );

  const filtered = useMemo(() => {
    if (compact || !search.trim()) return rows;
    const term = search.trim().toLowerCase();
    return rows.filter((row) =>
      columns.some((col) => {
        const val = row[col];
        return (
          val != null &&
          (String(val).toLowerCase().includes(term) || formatTableCell(val).toLowerCase().includes(term))
        );
      })
    );
  }, [rows, columns, search, compact]);

  const sorted = useMemo(() => {
    if (compact || !sortKey || !sortDir) return filtered;
    return [...filtered].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return sortDir === "asc" ? -1 : 1;
      if (bVal == null) return sortDir === "asc" ? 1 : -1;

      const aNum = Number(aVal);
      const bNum = Number(bVal);
      const aIsNum = Number.isFinite(aNum) && aVal !== "";
      const bIsNum = Number.isFinite(bNum) && bVal !== "";

      const cmp =
        aIsNum && bIsNum
          ? aNum - bNum
          : String(aVal).localeCompare(String(bVal), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir, compact]);

  const handleSort = (col: string) => {
    if (sortKey === col) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortKey(null);
        setSortDir(null);
      }
    } else {
      setSortKey(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  if (compact) {
    const previewRows = rows.slice(0, COMPACT_TABLE_MAX_ROWS);
    return (
      <div className="h-full w-full overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-(--bg-sidebar) sticky top-0 z-10">
              {columns.map((col) => (
                <th
                  key={col}
                  className="text-left font-semibold text-(--text-secondary) px-2.5 py-2 border-b border-(--border-subtle) whitespace-nowrap"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                className="border-b border-(--border-subtle) hover:bg-(--bg-root) transition-colors"
              >
                {columns.map((col) => {
                  const val = row[col];
                  return (
                    <td
                      key={col}
                      className="px-2.5 py-1.5 text-(--text-primary) whitespace-nowrap max-w-45 truncate"
                      title={val == null ? "" : String(val)}
                    >
                      {val == null ? "—" : formatTableCell(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(sorted.length / FULL_TABLE_ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = sorted.slice(
    (safePage - 1) * FULL_TABLE_ROWS_PER_PAGE,
    safePage * FULL_TABLE_ROWS_PER_PAGE
  );

  return (
    <div className="flex flex-col h-full w-full">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-(--border-subtle) bg-(--bg-root)">
        <div className="relative flex-1 max-w-xs">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--text-muted) pointer-events-none"
          />
          <input aria-label="Cari data di tabel"
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari data..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white border border-(--border-subtle) text-(--text-primary) placeholder:text-(--text-muted) focus:outline-none focus:border-(--emerald-700)"
          />
        </div>
        <span className="text-xs text-(--text-muted) whitespace-nowrap">
          {sorted.length.toLocaleString("id-ID")} baris
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-(--bg-sidebar) sticky top-0 z-10">
              {columns.map((col) => {
                const isActive = sortKey === col;
                return (
                  <th
                    key={col}
                    className="text-left font-semibold text-(--text-secondary) px-3 py-2.5 border-b border-(--border-subtle) whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col)}
                      className="inline-flex items-center gap-1 text-left font-semibold text-(--text-secondary) hover:text-(--text-primary) cursor-pointer bg-transparent border-0 p-0"
                    >
                      <span>{col}</span>
                      {isActive && sortDir === "asc" ? (
                        <ArrowUp size={12} className="text-(--emerald-700)" />
                      ) : isActive && sortDir === "desc" ? (
                        <ArrowDown size={12} className="text-(--emerald-700)" />
                      ) : (
                        <ArrowUpDown size={11} className="text-(--text-muted) opacity-60" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(columns.length, 1)}
                  className="px-4 py-8 text-center text-xs text-(--text-muted)"
                >
                  Tidak ada baris yang cocok dengan pencarian.
                </td>
              </tr>
            ) : (
              pagedRows.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className="border-b border-(--border-subtle) hover:bg-(--bg-root) transition-colors"
                >
                  {columns.map((col) => {
                    const val = row[col];
                    return (
                      <td
                        key={col}
                        className="px-3 py-2 text-(--text-primary) whitespace-nowrap max-w-65 truncate"
                        title={val == null ? "" : String(val)}
                      >
                        {val == null ? "—" : formatTableCell(val)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-(--border-subtle) bg-(--bg-root) text-xs text-(--text-secondary)">
          <span>
            {(safePage - 1) * FULL_TABLE_ROWS_PER_PAGE + 1}–
            {Math.min(safePage * FULL_TABLE_ROWS_PER_PAGE, sorted.length)} dari{" "}
            {sorted.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="px-2.5 py-1 rounded-md border border-(--border-subtle) bg-white text-(--text-primary) disabled:opacity-45 disabled:cursor-not-allowed hover:bg-(--bg-sidebar) cursor-pointer text-xs"
            >
              Sebelumnya
            </button>
            <span className="px-2 text-xs font-medium text-(--text-secondary)">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="px-2.5 py-1 rounded-md border border-(--border-subtle) bg-white text-(--text-primary) disabled:opacity-45 disabled:cursor-not-allowed hover:bg-(--bg-sidebar) cursor-pointer text-xs"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TableWidget({ rows, compact }: WidgetProps) {
  return <WidgetTableBody rows={rows} compact={compact} />;
}
