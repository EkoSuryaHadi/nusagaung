/**
 * Unified Metric Number Formatting & Safe CSV Export Utilities (Paket 4)
 *
 * Supports Indonesian business formats:
 * - standard: locale-formatted number (e.g. 1.250.000)
 * - compact: Rb / Jt / M / T Indonesian short scale (e.g. 1,25 Jt)
 * - currency_idr: Rupiah currency (e.g. Rp 1.250.000 or Rp 1,25 M when compact)
 * - percent: percentage display (e.g. 12,4%)
 */

export type NumberFormatMode = "standard" | "compact" | "currency_idr" | "percent";

export interface NumberFormatOptions {
  numberFormat?: NumberFormatMode | string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}

function clampDecimals(decimals: number | undefined, fallback: number): number {
  if (typeof decimals !== "number" || !Number.isFinite(decimals)) return fallback;
  return Math.min(Math.max(Math.floor(decimals), 0), 4);
}

function formatCompactIndonesian(num: number, decimals: number): string {
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";

  const formatScaled = (divisor: number, unit: string) => {
    const scaled = abs / divisor;
    const formatted = scaled.toLocaleString("id-ID", {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    });
    return `${sign}${formatted} ${unit}`;
  };

  if (abs >= 1_000_000_000_000) return formatScaled(1_000_000_000_000, "T");
  if (abs >= 1_000_000_000) return formatScaled(1_000_000_000, "M");
  if (abs >= 1_000_000) return formatScaled(1_000_000, "Jt");
  if (abs >= 1_000) return formatScaled(1_000, "Rb");

  return num.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function formatMetricValue(
  value: unknown,
  opts: NumberFormatOptions = {}
): string {
  if (value === null || value === undefined || value === "") return "—";

  const num = typeof value === "number" ? value : Number(value);
  if (typeof value === "boolean" || !Number.isFinite(num)) {
    return String(value);
  }

  const mode = (opts.numberFormat || "standard").toLowerCase();
  const prefix = opts.prefix ? String(opts.prefix) : "";
  const suffix = opts.suffix ? String(opts.suffix) : "";

  let core: string;

  switch (mode) {
    case "compact": {
      const dec = clampDecimals(opts.decimals, 1);
      core = formatCompactIndonesian(num, dec);
      break;
    }
    case "currency_idr": {
      const dec = clampDecimals(opts.decimals, 0);
      if (Math.abs(num) >= 1_000_000_000) {
        core = `Rp ${formatCompactIndonesian(num, clampDecimals(opts.decimals, 2))}`;
      } else {
        const formatted = num.toLocaleString("id-ID", {
          minimumFractionDigits: dec,
          maximumFractionDigits: dec,
        });
        core = `Rp ${formatted}`;
      }
      break;
    }
    case "percent": {
      const dec = clampDecimals(opts.decimals, 1);
      const formatted = num.toLocaleString("id-ID", {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
      });
      core = `${formatted}%`;
      break;
    }
    case "standard":
    default: {
      if (typeof opts.decimals === "number" && Number.isFinite(opts.decimals)) {
        const dec = clampDecimals(opts.decimals, 0);
        core = num.toLocaleString("id-ID", {
          minimumFractionDigits: dec,
          maximumFractionDigits: dec,
        });
      } else {
        core = num.toLocaleString("id-ID", { maximumFractionDigits: 2 });
      }
      break;
    }
  }

  return `${prefix}${core}${suffix}`;
}

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes CSV formula injection
 * (cells starting with =, +, -, @, tab, or CR).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Serializes rows into a UTF-8 CSV string with header row.
 */
export function serializeRowsToCsv(rows: Record<string, unknown>[]): string {
  if (!rows || rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(",")
  );
  return [headerLine, ...bodyLines].join("\n");
}

/**
 * Triggers a browser download of a widget's rows as a .csv file.
 */
export function downloadRowsAsCsv(rows: Record<string, unknown>[], fileBaseName: string): void {
  if (typeof window === "undefined" || !rows || rows.length === 0) return;
  const csv = serializeRowsToCsv(rows);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const safeName = (fileBaseName || "widget-data")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "widget_data";

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `${safeName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
