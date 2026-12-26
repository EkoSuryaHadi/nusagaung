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
const TIME = String.raw`(?:[ T](\d{1,2})[:.](\d{2})(?::(\d{2})(?:\.\d+)?)?(?: ?(?:Z|[+-]00(?::?00)?))?)?`;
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

const DAY_FIRST = dateParser(false);
const MONTH_FIRST = dateParser(true);

/**
 * Picks one format for a whole column. Values are counted one at a time, so a column of any
 * length can be judged in full without holding it in memory.
 */
class ColumnVote {
  private total = 0;
  private dayFirst = 0;
  private monthFirst = 0;
  private plain = 0;
  private indonesian = 0;
  private english = 0;
  private withComma = 0;
  private ambiguousComma = 0;
  private withDot = 0;
  private dotThousands = 0;

  constructor(private readonly name: string, private readonly minShare: number) {}

  add(value: string) {
    this.total++;
    // Day comes first in Indonesia. Month-first is used only when it explains more values.
    if (DAY_FIRST(value) !== null) this.dayFirst++;
    if (MONTH_FIRST(value) !== null) this.monthFirst++;
    if (plain(value) !== null) this.plain++;
    if (indonesian(value) !== null) this.indonesian++;
    if (english(value) !== null) this.english++;
    if (value.includes(",")) {
      this.withComma++;
      if (/^-?[1-9]\d{0,2},\d{3}$/.test(value)) this.ambiguousComma++;
    }
    if (value.includes(".")) {
      this.withDot++;
      if (DOT_GROUPS_RE.test(stripCurrency(value))) this.dotThousands++;
    }
  }

  /** The chosen format, or null when the values do not fit or are ambiguous. */
  result(): { kind: ColumnKind; parse: Parser } | null {
    if (this.total === 0) return null;
    const needed = Math.max(1, this.total * this.minShare);
    if (Math.max(this.dayFirst, this.monthFirst) >= needed) {
      return { kind: "date", parse: this.monthFirst > this.dayFirst ? MONTH_FIRST : DAY_FIRST };
    }
    if (isIdentifierOrCodeName(this.name)) return null;
    // "1,500" is 1.5 in Indonesian and 1500 in English: without other evidence, leave it alone.
    if (this.withComma > 0 && this.ambiguousComma === this.withComma && this.withDot === 0) return null;
    // "25.000" in a money column is 25 thousand, not 25.
    const thousands = MONEY_NAME_RE.test(this.name) && this.withDot > 0 && this.dotThousands === this.withDot;
    const options: [Parser, number][] = thousands
      ? [[indonesian, this.indonesian]]
      : [[plain, this.plain], [indonesian, this.indonesian], [english, this.english]];
    const [parse, count] = options.reduce((best, next) => (next[1] > best[1] ? next : best));
    return count >= needed ? { kind: "number", parse } : null;
  }
}

const isTextType = (type: string) => /^(text|character varying|varchar|string)/i.test(type);

export interface ColumnConversion<C> {
  columns: C[];
  kinds: Record<string, ColumnKind>;
  convert: (row: Record<string, unknown>) => Record<string, unknown>;
}

/**
 * Decides which TEXT columns hold numbers or dates. Feed every row to `add`, then call `finish`.
 * Columns in `expected` convert when at least half their values fit; the others keep their
 * text for the caller to reject.
 */
export function createColumnDetector<C extends { name: string; type: string }>(
  columns: C[],
  expected: (name: string) => boolean = () => false
): { add: (row: Record<string, unknown>) => void; finish: () => ColumnConversion<C> } {
  const votes = columns
    .filter((col) => isTextType(col.type) && !col.name.startsWith("_"))
    .map((col) => ({ name: col.name, vote: new ColumnVote(col.name, expected(col.name) ? 0.5 : 1) }));

  return {
    add(row) {
      for (const { name, vote } of votes) {
        const value = row[name];
        if (!isBlankCell(value)) vote.add(String(value).trim());
      }
    },
    finish() {
      const kinds: Record<string, ColumnKind> = {};
      const parsers: [string, Parser][] = [];
      for (const { name, vote } of votes) {
        const choice = vote.result();
        if (!choice) continue;
        kinds[name] = choice.kind;
        parsers.push([name, choice.parse]);
      }
      if (parsers.length === 0) return { columns, kinds, convert: (row) => row };
      return {
        kinds,
        columns: columns.map((c) =>
          kinds[c.name]
            ? { ...c, type: kinds[c.name] === "date" ? "timestamp without time zone" : "double precision" }
            : c
        ),
        convert(row) {
          const next = { ...row };
          for (const [name, parse] of parsers) {
            const value = row[name];
            next[name] = isBlankCell(value) ? null : parse(String(value).trim()) ?? value;
          }
          return next;
        },
      };
    },
  };
}

/** `createColumnDetector` for rows that are already in memory. */
export function normalizeTextColumns<C extends { name: string; type: string }>(
  columns: C[],
  rows: Record<string, unknown>[],
  expected: (name: string) => boolean = () => false
): { columns: C[]; rows: Record<string, unknown>[]; kinds: Record<string, ColumnKind> } {
  const detector = createColumnDetector(columns, expected);
  rows.forEach(detector.add);
  const { columns: typed, kinds, convert } = detector.finish();
  return { columns: typed, kinds, rows: Object.keys(kinds).length > 0 ? rows.map(convert) : rows };
}
