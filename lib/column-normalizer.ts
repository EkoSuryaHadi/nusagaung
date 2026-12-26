import { isIdentifierOrCodeName } from "@/lib/ai-column-match";

/**
 * Uploaded files land in Bronze as TEXT. This recognises numbers and dates, including
 * Indonesian formats ("Rp 1.500.000", "12,5", "13/01/2025"), from the values themselves.
 */

const BLANK_TOKENS = new Set(["", "-", "n/a", "na", "#n/a", "null", "none", "nan"]);
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8,
  sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};
const TIME = String.raw`(?:[ T](\d{1,2})[:.](\d{2})(?::(\d{2})(?:\.\d+)?)?)?`;
const YEAR_FIRST_RE = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TIME}$`);
const YEAR_LAST_RE = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})${TIME}$`);
const MONTH_NAME_RE = new RegExp(String.raw`^(\d{1,2})[ -]([A-Za-z]{3,9})[ -](\d{4})${TIME}$`);

const CURRENCY_RE = /^(-?)\s*(?:rp\.?|idr)\s*/i;
const PLAIN_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const DOT_GROUPS_RE = /^-?[1-9]\d{0,2}(?:\.\d{3})+$/;
const INDONESIAN_RE = /^-?(?:[1-9]\d{0,2}(?:\.\d{3})+|0|[1-9]\d*)(?:,\d+)?$/;
const ENGLISH_RE = /^-?(?:[1-9]\d{0,2}(?:,\d{3})+|0|[1-9]\d*)(?:\.\d+)?$/;
const MONEY_NAME_RE = /(harga|price|amount|total|omzet|revenue|sales|penjualan|biaya|cost|nominal|gaji|profit|margin|saldo|bayar|payment|debit|kredit|credit)/i;

export type ColumnKind = "number" | "date";
type Parser = (text: string) => string | number | null;

export function isBlankCell(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === "string" && BLANK_TOKENS.has(value.trim().toLowerCase());
}

function toNumber(text: string): number | null {
  if (text.replace(/\D/g, "").length > 15) return null; // would lose digits
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

const stripCurrency = (text: string) => text.replace(CURRENCY_RE, "$1");
const plain: Parser = (text) => (PLAIN_RE.test(text) ? toNumber(text) : null);
const indonesian: Parser = (text) => {
  const t = stripCurrency(text);
  return INDONESIAN_RE.test(t) ? toNumber(t.replace(/\./g, "").replace(",", ".")) : null;
};
const english: Parser = (text) => (ENGLISH_RE.test(text) ? toNumber(text.replace(/,/g, "")) : null);

function formatDate(y: number, m: number, d: number, time: (string | undefined)[]): string | null {
  const year = y < 100 ? 2000 + y : y;
  const [hh, mm, ss] = time.map((part) => Number(part ?? 0));
  const date = new Date(Date.UTC(year, m - 1, d, hh, mm, ss));
  // Date.UTC rolls 31 February over to March; such a value is not a date.
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || hh > 23 || mm > 59 || ss > 59) return null;
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function dateParser(monthFirst: boolean): Parser {
  return (text) => {
    let match = YEAR_FIRST_RE.exec(text);
    if (match) return formatDate(+match[1], +match[2], +match[3], match.slice(4, 7));
    match = YEAR_LAST_RE.exec(text);
    if (match) {
      const [day, month] = monthFirst ? [match[2], match[1]] : [match[1], match[2]];
      return formatDate(+match[3], +month, +day, match.slice(4, 7));
    }
    match = MONTH_NAME_RE.exec(text);
    const month = match && MONTHS[match[2].slice(0, 3).toLowerCase()];
    return match && month ? formatDate(+match[3], month, +match[1], match.slice(4, 7)) : null;
  };
}

/** Picks one format for the whole column, or null when the values do not fit or are ambiguous. */
function chooseParser(
  name: string,
  values: string[],
  minShare: number
): { kind: ColumnKind; parse: Parser } | null {
  const count = (parse: Parser) => values.reduce((n, v) => (parse(v) === null ? n : n + 1), 0);
  const needed = Math.max(1, values.length * minShare);

  // Day comes first in Indonesia. Month-first is used only when it explains more values.
  const dayFirst = dateParser(false);
  const monthFirst = dateParser(true);
  const dayFirstCount = count(dayFirst);
  if (dayFirstCount > 0 || count(monthFirst) > 0) {
    const monthFirstCount = count(monthFirst);
    const parse = monthFirstCount > dayFirstCount ? monthFirst : dayFirst;
    if (Math.max(dayFirstCount, monthFirstCount) >= needed) return { kind: "date", parse };
  }

  if (isIdentifierOrCodeName(name)) return null;
  // "1,500" is 1.5 in Indonesian and 1500 in English: without other evidence, leave it alone.
  const withComma = values.filter((v) => v.includes(","));
  const ambiguousComma =
    withComma.length > 0 && withComma.every((v) => /^-?[1-9]\d{0,2},\d{3}$/.test(v)) && !values.some((v) => v.includes("."));
  if (ambiguousComma) return null;

  // "25.000" in a money column is 25 thousand, not 25.
  const dotted = values.filter((v) => v.includes("."));
  const dottedThousands =
    MONEY_NAME_RE.test(name) && dotted.length > 0 && dotted.every((v) => DOT_GROUPS_RE.test(stripCurrency(v)));
  const parsers = dottedThousands ? [indonesian] : [plain, indonesian, english];
  let best: Parser | null = null;
  let bestCount = 0;
  for (const parse of parsers) {
    const n = count(parse);
    if (n > bestCount) [best, bestCount] = [parse, n];
  }
  return best && bestCount >= needed ? { kind: "number", parse: best } : null;
}

const isTextType = (type: string) => /^(text|character varying|varchar|string)/i.test(type);

/**
 * Converts TEXT columns whose values are all numbers or all dates. Columns in `expected`
 * convert when at least half their values fit; the others keep their text for the caller to reject.
 */
export function normalizeTextColumns<C extends { name: string; type: string }>(
  columns: C[],
  rows: Record<string, unknown>[],
  expected: (name: string) => boolean = () => false
): { columns: C[]; rows: Record<string, unknown>[]; kinds: Record<string, ColumnKind> } {
  const kinds: Record<string, ColumnKind> = {};
  const parsers: Record<string, Parser> = {};

  for (const col of columns) {
    if (!isTextType(col.type) || col.name.startsWith("_")) continue;
    const values: string[] = [];
    for (const row of rows) {
      const value = row[col.name];
      if (!isBlankCell(value)) values.push(String(value).trim());
    }
    if (values.length === 0) continue;
    const choice = chooseParser(col.name, values, expected(col.name) ? 0.5 : 1);
    if (choice) {
      kinds[col.name] = choice.kind;
      parsers[col.name] = choice.parse;
    }
  }

  const names = Object.keys(kinds);
  if (names.length === 0) return { columns, rows, kinds };
  return {
    kinds,
    columns: columns.map((c) =>
      kinds[c.name]
        ? { ...c, type: kinds[c.name] === "date" ? "timestamp without time zone" : "double precision" }
        : c
    ),
    rows: rows.map((row) => {
      const next = { ...row };
      for (const name of names) {
        const value = row[name];
        next[name] = isBlankCell(value) ? null : parsers[name](String(value).trim()) ?? value;
      }
      return next;
    }),
  };
}
