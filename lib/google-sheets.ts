import { parse } from "csv-parse/sync";

/** A problem the user can fix, such as a wrong link or a private sheet. */
export class GoogleSheetError extends Error {}

const PRIVATE_SHEET =
  "Spreadsheet bersifat privat. Silakan ubah izin berbagi Google Sheets ke 'Siapa saja yang memiliki link dapat melihat' (General access: Anyone with the link).";

export interface GoogleSheetData {
  spreadsheetId: string;
  gid: string;
  exportUrl: string;
  csv: string;
  records: Record<string, unknown>[];
  columns: string[];
}

/** Downloads one tab of a Google Sheet that is shared by link. */
export async function downloadGoogleSheet(url: string): Promise<GoogleSheetData> {
  const spreadsheetId = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)?.[1];
  if (!spreadsheetId) {
    throw new GoogleSheetError(
      "Format link Google Sheets tidak valid. Pastikan format link seperti: https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit"
    );
  }
  const gid = url.match(/[#&?]gid=([0-9]+)/)?.[1] ?? "0";
  const exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
  const res = await fetch(exportUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; GaungNusa-Lakehouse/1.0)",
      Accept: "text/csv,text/plain,*/*",
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    throw new GoogleSheetError(
      `Gagal mengakses Google Spreadsheet (HTTP ${res.status}). Pastikan hak akses diatur ke "Siapa saja yang memiliki link dapat melihat" (Anyone with the link can view).`
    );
  }
  const csv = await res.text();
  // A private sheet answers with a login page instead of CSV.
  if (/^\s*<(!doctype )?html/i.test(csv) || csv.includes("accounts.google.com")) {
    throw new GoogleSheetError(PRIVATE_SHEET);
  }
  const records = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
  }) as Record<string, unknown>[];
  const columns = records.length > 0 ? Object.keys(records[0]) : [];
  if (columns.length === 0) {
    throw new GoogleSheetError("Spreadsheet kosong atau tidak memiliki baris header yang valid.");
  }
  return { spreadsheetId, gid, exportUrl, csv, records, columns };
}
