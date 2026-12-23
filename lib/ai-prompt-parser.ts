/**
 * Offline natural-language prompt parser (Bahasa Indonesia + English).
 *
 * Turns a free-text request such as
 *   "tampilkan omzet per region bulan ini, tren bulanan, dan top 5 produk berdasarkan laba"
 * into a structured intent (one request per widget + global filters / period)
 * WITHOUT any LLM. Everything is deterministic and grounded in the real schema:
 * a phrase is only used when it resolves to an existing column.
 */
import {
  isCategoryColumn,
  isDateColumn,
  isNumericColumn,
  levenshtein,
  normalizeIdent,
  type SchemaCol,
} from "@/lib/ai-column-match";

export type ParsedAgg = "SUM" | "AVG" | "COUNT" | "MIN" | "MAX";
export type ParsedGranularity = "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";
export type ParsedChart = "LINE" | "AREA" | "BAR" | "PIE" | "GAUGE" | "TABLE" | "KPI" | "COMBO";
export type ParsedOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte";

export interface ParsedFilter {
  field: string;
  value: string;
  operator: ParsedOperator;
}

export interface ParsedDateRange {
  preset: "7d" | "30d" | "90d" | "mtd" | "qtd" | "ytd" | "custom";
  from?: string;
  to?: string;
  label: string;
}

export interface RequestIntent {
  text: string;
  chart?: ParsedChart;
  metrics: string[];
  aggregation?: ParsedAgg;
  groupBy?: string;
  granularity?: ParsedGranularity;
  wantTrend?: boolean;
  countRows?: boolean;
  topN?: number;
  sortDir?: "ASC" | "DESC";
  horizontal?: boolean;
  stacked?: boolean;
  targetValue?: number;
  numberFormat?: "currency_idr" | "percent" | "compact";
}

export interface PromptIntent {
  raw: string;
  requests: RequestIntent[];
  dateRange?: ParsedDateRange;
  filters: ParsedFilter[];
  exclude: ParsedChart[];
  matched: string[];
  unmatched: string[];
  isEmpty: boolean;
}

export interface ParserContext {
  columns: SchemaCol[];
  /** Known distinct values for category columns, used to detect "di Jakarta" style filters. */
  sampleValues?: Record<string, string[]>;
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

/* ───────────────────────── Dictionaries ───────────────────────── */

interface AliasEntry {
  words: string[];
  re: RegExp;
  kind: "metric" | "dimension";
}

const ALIASES: AliasEntry[] = [
  { words: ["omzet", "penjualan", "pendapatan", "sales", "revenue", "income", "pemasukan"], re: /(sales|revenue|omzet|amount|total|penjualan|pendapatan|income|gmv|nilai)/, kind: "metric" },
  { words: ["keuntungan", "laba", "untung", "profit", "margin"], re: /(profit|laba|margin|untung)/, kind: "metric" },
  { words: ["biaya", "cost", "ongkos", "pengeluaran", "expense", "beban"], re: /(cost|biaya|expense|ongkos|beban|pengeluaran)/, kind: "metric" },
  { words: ["harga", "price"], re: /(price|harga)/, kind: "metric" },
  { words: ["kuantitas", "qty", "quantity", "unit terjual", "jumlah terjual", "volume"], re: /(qty|quantity|kuantitas|unit|volume|jumlah)/, kind: "metric" },
  { words: ["diskon", "discount"], re: /(discount|diskon)/, kind: "metric" },
  { words: ["skor", "score", "rating", "nilai rata"], re: /(score|rating|skor)/, kind: "metric" },
  { words: ["usia", "umur", "age"], re: /(age|usia|umur)/, kind: "metric" },
  { words: ["suhu", "temperatur", "temperature", "temp"], re: /(temp|suhu)/, kind: "metric" },
  { words: ["kelembapan", "kelembaban", "humidity"], re: /(humid|kelembap|kelembab)/, kind: "metric" },
  { words: ["tekanan", "pressure"], re: /(press|tekanan)/, kind: "metric" },
  { words: ["tegangan", "voltage", "volt"], re: /(volt|tegangan)/, kind: "metric" },
  { words: ["arus", "ampere", "current"], re: /(amp|current|arus)/, kind: "metric" },
  { words: ["daya", "power", "watt"], re: /(watt|power|daya)/, kind: "metric" },
  { words: ["energi", "energy", "kwh"], re: /(kwh|energy|energi)/, kind: "metric" },
  { words: ["baterai", "battery"], re: /(batt|baterai)/, kind: "metric" },
  { words: ["sinyal", "signal", "rssi"], re: /(rssi|signal|sinyal)/, kind: "metric" },
  { words: ["getaran", "vibrasi", "vibration"], re: /(vibrat|getaran|vibrasi)/, kind: "metric" },
  { words: ["kecepatan", "speed", "rpm"], re: /(rpm|speed|kecepatan)/, kind: "metric" },
  { words: ["ketinggian", "level"], re: /(level|ketinggian|tinggi)/, kind: "metric" },
  { words: ["ph", "keasaman"], re: /(^|[^a-z])ph([^a-z]|$)/, kind: "metric" },
  { words: ["co2", "karbon dioksida"], re: /co2/, kind: "metric" },
  { words: ["pelanggan", "customer", "konsumen", "pembeli", "buyer", "klien", "client"], re: /(customer|pelanggan|client|buyer|konsumen|klien)/, kind: "dimension" },
  { words: ["produk", "barang", "item", "sku"], re: /(product|produk|item|sku|barang)/, kind: "dimension" },
  { words: ["kategori", "category", "jenis", "tipe", "type", "segmen", "segment"], re: /(category|kategori|jenis|type|tipe|segment)/, kind: "dimension" },
  { words: ["wilayah", "region", "daerah", "area", "zona", "zone"], re: /(region|wilayah|area|zona|zone|daerah)/, kind: "dimension" },
  { words: ["kota", "city"], re: /(city|kota)/, kind: "dimension" },
  { words: ["provinsi", "province", "negara", "country", "state"], re: /(province|provinsi|state|country|negara)/, kind: "dimension" },
  { words: ["cabang", "toko", "store", "branch", "outlet"], re: /(store|toko|branch|cabang|outlet)/, kind: "dimension" },
  { words: ["salesman", "karyawan", "pegawai", "employee", "agen", "agent", "sales person"], re: /(salesman|sales_?person|employee|karyawan|pegawai|agent|seller)/, kind: "dimension" },
  { words: ["pembayaran", "payment", "metode bayar"], re: /(payment|pembayaran|metode)/, kind: "dimension" },
  { words: ["status", "kondisi"], re: /(status|kondisi|state)/, kind: "dimension" },
  { words: ["perangkat", "device", "sensor", "mesin", "alat", "node", "gateway", "aset", "asset"], re: /(device|sensor|machine|mesin|node|gateway|alat|asset|meter|tracker)/, kind: "dimension" },
  { words: ["lokasi", "location", "tempat", "site"], re: /(location|lokasi|site|place|tempat)/, kind: "dimension" },
  { words: ["gender", "jenis kelamin"], re: /(gender|sex|kelamin)/, kind: "dimension" },
];

const GENERIC_TOKENS = new Set([
  "id", "no", "at", "by", "of", "the", "is", "in", "to", "name", "code", "kode",
  "total", "jumlah", "count", "sum", "avg", "min", "max", "average", "mean", "data", "nilai", "rata",
]);

const AGG_PATTERNS: Array<{ agg: ParsedAgg; re: RegExp; label: string }> = [
  { agg: "AVG", re: /\b(rata[- ]?rata|rerata|average|avg|mean)\b/, label: "rata-rata" },
  { agg: "MAX", re: /\b(tertinggi|terbesar|maksimum|maksimal|maximum|max|puncak|peak|highest)\b/, label: "maksimum" },
  { agg: "MIN", re: /\b(terendah|terkecil|minimum|minimal|min|lowest)\b/, label: "minimum" },
  { agg: "COUNT", re: /\b(count|hitung|cacah)\b/, label: "hitung" },
  { agg: "SUM", re: /\b(total|jumlah|sum|akumulasi|kumulatif|keseluruhan)\b/, label: "total" },
];

const COUNT_NOUNS =
  "baris|data|record|rekaman|transaksi|pesanan|order|orders|kunjungan|pembacaan|event|kejadian|insiden|alert|peringatan|tiket|ticket|pengguna|user|users|log|laporan";

const GRANULARITY_PATTERNS: Array<{ g: ParsedGranularity; re: RegExp }> = [
  { g: "minute", re: /\b(?:per|tiap|setiap)\s*menit\b|\bmenitan\b|\bper[- ]?minute\b|\bminutely\b/ },
  { g: "hour", re: /\b(?:per|tiap|setiap)\s*jam\b|\bjam[- ]?jam(?:an)?\b|\bhourly\b|\bper[- ]?hour\b/ },
  { g: "week", re: /\b(?:per|tiap|setiap)\s*(?:minggu|pekan)\b|\bmingguan\b|\bweekly\b|\bper[- ]?week\b/ },
  { g: "month", re: /\b(?:per|tiap|setiap)\s*bulan\b|\bbulanan\b|\bmonthly\b|\bper[- ]?month\b/ },
  { g: "quarter", re: /\b(?:per|tiap|setiap)\s*(?:kuartal|triwulan)\b|\bkuartalan\b|\btriwulanan\b|\bquarterly\b/ },
  { g: "year", re: /\b(?:per|tiap|setiap)\s*tahun\b|\btahunan\b|\byearly\b|\bannual(?:ly)?\b|\bper[- ]?year\b/ },
  { g: "day", re: /\b(?:per|tiap|setiap)\s*hari\b|\bharian\b|\bdaily\b|\bper[- ]?day\b/ },
];

const GRANULARITY_WORDS: Record<string, ParsedGranularity> = {
  menit: "minute", minute: "minute", jam: "hour", hour: "hour", hari: "day", day: "day",
  tanggal: "day", date: "day", minggu: "week", pekan: "week", week: "week", bulan: "month",
  month: "month", kuartal: "quarter", triwulan: "quarter", quarter: "quarter", tahun: "year", year: "year",
};

const CHART_PATTERNS: Array<{ chart: ParsedChart; re: RegExp }> = [
  { chart: "GAUGE", re: /\b(gauge|meter|speedometer|ambang|threshold|capaian|pencapaian target)\b/ },
  { chart: "TABLE", re: /\b(tabel|table|daftar|rincian|detail|log|list|rekap baris)\b/ },
  { chart: "PIE", re: /\b(pie|donut|donat|proporsi|komposisi|persentase|porsi|distribusi|share|sebaran)\b/ },
  { chart: "COMBO", re: /\b(kombinasi|combo|dual[- ]?axis|dua sumbu)\b/ },
  { chart: "AREA", re: /\b(area|kumulatif)\b/ },
  { chart: "LINE", re: /\b(tren|trend|perkembangan|pertumbuhan|dari waktu ke waktu|timeline|time series|line|garis|naik turun|fluktuasi|pergerakan|histori|riwayat)\b/ },
  { chart: "KPI", re: /\b(kpi|indikator|scorecard|angka total|nilai total|ringkasan angka)\b/ },
  { chart: "BAR", re: /\b(bar|batang|ranking|peringkat|perbandingan|bandingkan|komparasi|compare|comparison|top|teratas|terbawah|terbaik|terburuk|terlaris)\b/ },
];

const EXCLUDE_RE =
  /\b(?:tanpa|jangan(?:\s+(?:pakai|gunakan|tampilkan|sertakan))?|hilangkan|exclude|without|no)\s+(?:chart\s+|grafik\s+)?(tabel|table|pie|donut|gauge|kpi|area|line|garis|bar|batang)\b/g;

const EXCLUDE_MAP: Record<string, ParsedChart> = {
  tabel: "TABLE", table: "TABLE", pie: "PIE", donut: "PIE", gauge: "GAUGE", kpi: "KPI",
  area: "AREA", line: "LINE", garis: "LINE", bar: "BAR", batang: "BAR",
};

const NUMBER_WORDS: Record<string, number> = {
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
  sebelas: 11, "dua belas": 12, "lima belas": 15, "dua puluh": 20, "tiga puluh": 30,
};

const MONTHS: Record<string, number> = {
  januari: 1, january: 1, februari: 2, february: 2, maret: 3, march: 3, april: 4, mei: 5, may: 5,
  juni: 6, june: 6, juli: 7, july: 7, agustus: 8, august: 8, september: 9, oktober: 10, october: 10,
  november: 11, desember: 12, december: 12,
};

const STOP_AFTER_CAPTURE = new Set([
  "dan", "serta", "untuk", "dengan", "di", "pada", "yang", "dalam", "selama", "lalu", "kemudian",
  "and", "for", "with", "in", "on", "the", "tahun", "bulan", "minggu", "hari", "terakhir",
]);

/* ───────────────────────── Helpers ───────────────────────── */

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function iso(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function utc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d));
}
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wordsToDigits(text: string): string {
  return text.replace(
    /\b(dua puluh|tiga puluh|lima belas|dua belas|sebelas|sepuluh|sembilan|delapan|tujuh|enam|lima|empat|tiga|dua|satu)\b(?=\s*(?:besar|teratas|terbaik|terbawah|terendah|terlaris|terburuk|produk|hari|minggu|pekan|bulan|tahun|kuartal))/g,
    (m) => String(NUMBER_WORDS[m] ?? m)
  );
}

function tokenizeName(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/* ───────────────────────── Column reference finder ───────────────────────── */

interface Ref {
  col: SchemaCol;
  start: number;
  end: number;
  weight: number;
}

interface LexEntry {
  key: string;
  col: SchemaCol;
  weight: number;
}

function buildLexicon(columns: SchemaCol[]): LexEntry[] {
  const lex: LexEntry[] = [];
  for (const col of columns) {
    const tokens = tokenizeName(col.name);
    const full = tokens.join(" ");
    if (full) lex.push({ key: full, col, weight: 200 + full.length });
    if (tokens.length > 1) {
      for (const t of tokens) {
        if (t.length >= 3 && !GENERIC_TOKENS.has(t)) lex.push({ key: t, col, weight: 50 + t.length });
      }
    }
  }
  for (const alias of ALIASES) {
    const candidates = columns.filter((c) => alias.re.test(c.name.toLowerCase()));
    if (candidates.length === 0) continue;
    const preferred =
      candidates.find((c) => (alias.kind === "metric" ? isNumericColumn(c) : !isNumericColumn(c))) ??
      (alias.kind === "metric" ? undefined : candidates[0]);
    if (!preferred) continue;
    for (const w of alias.words) lex.push({ key: w, col: preferred, weight: 60 + w.length });
  }
  return lex;
}

function findColumnRefs(text: string, columns: SchemaCol[], lexicon: LexEntry[]): Ref[] {
  const found: Ref[] = [];
  const sorted = [...lexicon].sort((a, b) => b.weight - a.weight);
  for (const entry of sorted) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRe(entry.key).replace(/\s+/g, "\\s+")}(?![a-z0-9])`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      found.push({ col: entry.col, start: m.index, end: m.index + m[0].length, weight: entry.weight });
    }
  }

  // Fuzzy pass for typos (e.g. "pnjualan" is NOT handled; "penjualn" -> 1 edit away from a token)
  const wordRe = /[a-z0-9]{5,}/g;
  let w: RegExpExecArray | null;
  while ((w = wordRe.exec(text)) !== null) {
    const token = w[0];
    const start = w.index;
    const end = start + token.length;
    if (found.some((f) => start < f.end && f.start < end)) continue;
    for (const col of columns) {
      const hit = tokenizeName(col.name).some(
        (t) => t.length >= 5 && !GENERIC_TOKENS.has(t) && levenshtein(token, t) <= 1
      );
      if (hit) {
        found.push({ col, start, end, weight: 20 });
        break;
      }
    }
  }

  found.sort((a, b) => b.weight - a.weight || a.start - b.start);
  const accepted: Ref[] = [];
  for (const f of found) {
    if (!accepted.some((a) => f.start < a.end && a.start < f.end)) accepted.push(f);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

/* ───────────────────────── Global extraction ───────────────────────── */

function extractDateRange(text: string, now: Date): { range?: ParsedDateRange; text: string } {
  const y = now.getUTCFullYear();
  const mo = now.getUTCMonth() + 1;
  const today = utc(y, mo, now.getUTCDate());
  let range: ParsedDateRange | undefined;
  let out = text;

  const take = (re: RegExp, build: (m: RegExpExecArray) => ParsedDateRange | undefined): boolean => {
    const m = re.exec(out);
    if (!m) return false;
    const built = build(m);
    if (!built) return false;
    range = built;
    out = out.replace(m[0], " ");
    return true;
  };

  const rolling = (days: number, label: string): ParsedDateRange => {
    if (days <= 7) return { preset: "7d", label };
    if (days <= 30 && days >= 28) return { preset: "30d", label };
    if (days === 30) return { preset: "30d", label };
    if (days === 90) return { preset: "90d", label };
    const from = new Date(today.getTime() - (days - 1) * 86400000);
    return { preset: "custom", from: iso(from), to: iso(today), label: `${label} (rentang tetap)` };
  };

  // "N hari/minggu/bulan/tahun terakhir"
  take(
    /\b(?:(\d+)\s*(hari|minggu|pekan|bulan|tahun)\s*(?:terakhir|belakangan|ke belakang|lalu))\b|\b(?:last|past)\s*(\d+)\s*(day|week|month|year)s?\b/,
    (m) => {
      const n = parseInt(m[1] ?? m[3], 10);
      const unit = (m[2] ?? m[4]) as string;
      if (!n || n <= 0) return undefined;
      const mult = /hari|day/.test(unit) ? 1 : /minggu|pekan|week/.test(unit) ? 7 : /bulan|month/.test(unit) ? 30 : 365;
      return rolling(n * mult, `${n} ${unit} terakhir`);
    }
  ) ||
    take(/\b(seminggu|sepekan|minggu terakhir|pekan terakhir)\b/, () => ({ preset: "7d", label: "7 hari terakhir" })) ||
    take(/\b(sebulan terakhir|bulan terakhir|last month to date)\b/, () => ({ preset: "30d", label: "30 hari terakhir" })) ||
    take(/\b(kuartal terakhir|triwulan terakhir|sekuartal terakhir)\b/, () => ({ preset: "90d", label: "90 hari terakhir" })) ||
    take(/\b(bulan ini|this month|month to date|mtd)\b/, () => ({ preset: "mtd", label: "bulan ini" })) ||
    take(/\b(kuartal ini|triwulan ini|this quarter|qtd)\b/, () => ({ preset: "qtd", label: "kuartal ini" })) ||
    take(/\b(tahun ini|this year|year to date|ytd)\b/, () => ({ preset: "ytd", label: "tahun ini" })) ||
    take(/\b(bulan lalu|last month|bulan kemarin)\b/, () => {
      const first = utc(mo === 1 ? y - 1 : y, mo === 1 ? 12 : mo - 1, 1);
      const last = new Date(utc(y, mo, 1).getTime() - 86400000);
      return { preset: "custom", from: iso(first), to: iso(last), label: "bulan lalu" };
    }) ||
    take(/\b(tahun lalu|last year|tahun kemarin)\b/, () => ({
      preset: "custom", from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: "tahun lalu",
    })) ||
    take(/\b(hari ini|today)\b/, () => ({ preset: "custom", from: iso(today), to: iso(today), label: "hari ini" })) ||
    take(/\b(kemarin|yesterday)\b/, () => {
      const d = new Date(today.getTime() - 86400000);
      return { preset: "custom", from: iso(d), to: iso(d), label: "kemarin" };
    }) ||
    take(/\b(minggu ini|pekan ini|this week)\b/, () => {
      const dow = (today.getUTCDay() + 6) % 7; // Monday = 0
      const from = new Date(today.getTime() - dow * 86400000);
      return { preset: "custom", from: iso(from), to: iso(today), label: "minggu ini" };
    }) ||
    take(/\b(?:kuartal|triwulan|quarter|q)\s*([1-4])(?:\s*(?:tahun\s*)?(20\d{2}))?\b/, (m) => {
      const q = parseInt(m[1], 10);
      const yy = m[2] ? parseInt(m[2], 10) : y;
      const first = utc(yy, (q - 1) * 3 + 1, 1);
      const last = new Date(utc(yy, q * 3 + 1, 1).getTime() - 86400000);
      return { preset: "custom", from: iso(first), to: iso(last), label: `Q${q} ${yy}` };
    }) ||
    take(
      /\b(?:bulan\s+)?(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|may|june|july|august|october|december)(?:\s+(20\d{2}))?\b/,
      (m) => {
        const mm = MONTHS[m[1]];
        const yy = m[2] ? parseInt(m[2], 10) : y;
        const first = utc(yy, mm, 1);
        const last = new Date(utc(mm === 12 ? yy + 1 : yy, mm === 12 ? 1 : mm + 1, 1).getTime() - 86400000);
        return { preset: "custom", from: iso(first), to: iso(last), label: `${m[1]} ${yy}` };
      }
    ) ||
    take(/\b(?:tahun\s+|pada\s+|di\s+|in\s+|year\s+)?(20\d{2}|19\d{2})\b/, (m) => {
      const yy = parseInt(m[1], 10);
      return { preset: "custom", from: `${yy}-01-01`, to: `${yy}-12-31`, label: `tahun ${yy}` };
    });

  return { range, text: out };
}

const NUM = "(\\d+(?:[.,]\\d+)?)";
const COMPARATORS: Array<{ re: RegExp; op: ParsedOperator; label: string }> = [
  { re: new RegExp(`(?:>=|minimal|setidaknya|at least|sekurangnya)\\s*${NUM}`, "g"), op: "gte", label: ">=" },
  { re: new RegExp(`(?:<=|maksimal|paling tinggi|at most|selambatnya)\\s*${NUM}`, "g"), op: "lte", label: "<=" },
  { re: new RegExp(`(?:di ?atas|lebih dari|lebih besar dari|melebihi|lebih tinggi dari|above|over|greater than|>)\\s*${NUM}`, "g"), op: "gt", label: ">" },
  { re: new RegExp(`(?:di ?bawah|kurang dari|lebih kecil dari|lebih rendah dari|below|under|less than|<)\\s*${NUM}`, "g"), op: "lt", label: "<" },
];

function extractFilters(
  text: string,
  ctx: ParserContext,
  lexicon: LexEntry[],
  matched: string[]
): { filters: ParsedFilter[]; text: string } {
  const filters: ParsedFilter[] = [];
  let out = text;

  // Numeric comparisons: "suhu di atas 30", "humidity < 40"
  for (const c of COMPARATORS) {
    c.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    const pieces: Array<{ idx: number; len: number; num: string }> = [];
    while ((m = c.re.exec(out)) !== null) pieces.push({ idx: m.index, len: m[0].length, num: m[1] });
    for (const p of pieces.reverse()) {
      const before = out.slice(Math.max(0, p.idx - 45), p.idx);
      const refs = findColumnRefs(before, ctx.columns, lexicon).filter((r) => isNumericColumn(r.col));
      const ref = refs[refs.length - 1];
      if (!ref) continue;
      const value = p.num.replace(",", ".");
      filters.push({ field: ref.col.name, value, operator: c.op });
      matched.push(`filter: ${ref.col.name} ${c.label} ${value}`);
      out = out.slice(0, p.idx) + " " + out.slice(p.idx + p.len);
    }
  }

  // Explicit "kolom = nilai" / "kolom: nilai" / "kolom adalah nilai"
  const explicit = /([a-z][a-z0-9_ ]{1,30}?)\s*(?:=|:|sama dengan|adalah|is)\s*["']?([a-z0-9][^",;]*?)["']?(?=,|;|\.|\bdan\b|\bserta\b|$)/g;
  let em: RegExpExecArray | null;
  while ((em = explicit.exec(out)) !== null) {
    const refs = findColumnRefs(em[1], ctx.columns, lexicon).filter((r) => isCategoryColumn(r.col));
    const ref = refs[refs.length - 1];
    if (!ref) continue;
    const value = em[2].trim();
    if (!value) continue;
    const known = ctx.sampleValues?.[ref.col.name];
    const exact = known?.find((v) => v.toLowerCase() === value.toLowerCase());
    if (known && known.length > 0 && !exact) continue;
    const val = exact ?? value;
    if (!filters.some((f) => f.field === ref.col.name && f.value === val)) {
      filters.push({ field: ref.col.name, value: val, operator: "eq" });
      matched.push(`filter: ${ref.col.name} = ${val}`);
    }
    out = out.replace(em[0], ` ${em[1]} `);
  }

  // Known category values: "di Jakarta", "kecuali Surabaya"
  if (ctx.sampleValues) {
    for (const [colName, values] of Object.entries(ctx.sampleValues)) {
      const col = ctx.columns.find((c) => c.name === colName);
      if (!col || !isCategoryColumn(col)) continue;
      for (const v of values) {
        if (!v || v.length < 2 || /^\d+$/.test(v)) continue;
        const re = new RegExp(`(?<![a-z0-9])${escapeRe(v.toLowerCase()).replace(/\s+/g, "\\s+")}(?![a-z0-9])`);
        const m = re.exec(out);
        if (!m) continue;
        const before = out.slice(Math.max(0, m.index - 16), m.index);
        const negated = /(kecuali|selain|bukan|tidak termasuk|exclude|non)\s*$/.test(before);
        if (filters.some((f) => f.field === colName && f.value.toLowerCase() === v.toLowerCase())) continue;
        filters.push({ field: colName, value: v, operator: negated ? "neq" : "eq" });
        matched.push(`filter: ${colName} ${negated ? "!=" : "="} ${v}`);
        out = out.replace(m[0], " ");
      }
    }
  }

  return { filters, text: out };
}

/* ───────────────────────── Clause parsing ───────────────────────── */

function splitClauses(text: string): string[] {
  const rough = text
    .split(/\n|;|\.(?!\d)|,(?!\d)|\blalu\b|\bkemudian\b|\bselain itu\b|\bserta juga\b|\bserta\b|\bjuga\b|\bplus\b|&/g)
    .map((s) => s.trim())
    .filter(Boolean);

  // Split on "dan" only when the right side starts a new visual request.
  const result: string[] = [];
  const visualHint =
    /\b(per|tiap|setiap|berdasarkan|tren|trend|top|teratas|proporsi|komposisi|distribusi|bandingkan|perbandingan|tabel|table|gauge|ranking|peringkat|pie|donut|bar|line|area|kpi|harian|bulanan|mingguan|tahunan)\b/;
  for (const part of rough) {
    const pieces = part.split(/\bdan\b|\band\b/g).map((s) => s.trim()).filter(Boolean);
    if (pieces.length <= 1) {
      result.push(part);
      continue;
    }
    let current = pieces[0];
    for (let i = 1; i < pieces.length; i++) {
      if (visualHint.test(pieces[i])) {
        result.push(current);
        current = pieces[i];
      } else {
        current += " dan " + pieces[i];
      }
    }
    result.push(current);
  }
  return result;
}

const FILLER_RE =
  /\b(tampilkan|tampilin|buatkan|buat|lihat|saya|ingin|mau|tolong|dashboard|dasbor|visualisasi|grafik|chart|show|display|create|please|give|me|saya ingin|bisa|dong|nih|sebuah|yang|menampilkan|menunjukkan|menunjukan|analisa|analisis|tentang|mengenai|dari|data|semua|seluruh|the|a|an|of|to|for|dengan|menggunakan)\b/g;

function parseClause(clause: string, ctx: ParserContext, lexicon: LexEntry[], matched: string[], unmatched: string[]): RequestIntent | null {
  let text = " " + clause.toLowerCase().replace(/\s+/g, " ").trim() + " ";
  const req: RequestIntent = { text: clause.trim(), metrics: [] };

  // Granularity first, so "per bulan" is not mistaken for a group-by column.
  for (const g of GRANULARITY_PATTERNS) {
    const m = g.re.exec(text);
    if (m) {
      req.granularity = g.g;
      text = text.replace(m[0], " ");
      matched.push(`${m[0].trim()} → granularitas ${g.g}`);
      break;
    }
  }

  // Top / bottom N
  let bottom = false;
  const topRe = /\b(?:top|bottom|teratas|terbawah)\s*(\d+)\b|\b(\d+)\s*(?:besar|teratas|terbaik|terlaris|tertinggi|terbanyak|terbawah|terendah|terkecil|terburuk|paling)\b/;
  const tm = topRe.exec(text);
  if (tm) {
    req.topN = Math.min(50, Math.max(1, parseInt(tm[1] ?? tm[2], 10)));
    bottom = /bottom|terbawah|terendah|terkecil|terburuk/.test(tm[0]);
    matched.push(`${tm[0].trim()} → ${bottom ? "bottom" : "top"} ${req.topN}`);
    text = text.replace(tm[0], " ");
  } else if (/\b(top|teratas|terlaris|terbaik)\b/.test(text)) {
    req.topN = 10;
    bottom = false;
    matched.push("top → top 10");
  } else if (/\b(bottom|terbawah|terburuk)\b/.test(text)) {
    req.topN = 10;
    bottom = true;
    matched.push("bottom → bottom 10");
  }
  if (/\b(terendah|terkecil|paling sedikit|tersedikit|lowest)\b/.test(text) && req.topN) bottom = true;
  if (req.topN) req.sortDir = bottom ? "ASC" : "DESC";
  if (!req.sortDir && /\b(tertinggi|terbesar|terbanyak|terlaris|highest|descending|menurun)\b/.test(text)) req.sortDir = "DESC";
  if (!req.sortDir && /\b(terendah|terkecil|tersedikit|lowest|ascending|menaik)\b/.test(text)) req.sortDir = "ASC";

  // Chart hint
  for (const c of CHART_PATTERNS) {
    if (c.re.test(text)) {
      req.chart = c.chart;
      break;
    }
  }
  if (/\b(horizontal|mendatar)\b/.test(text) || (req.topN && (req.chart === "BAR" || !req.chart))) req.horizontal = true;
  if (/\b(bertumpuk|stacked|stack)\b/.test(text)) req.stacked = true;
  if (req.chart === "LINE" || req.chart === "AREA" || /\b(dari waktu ke waktu|sepanjang waktu|over time)\b/.test(text)) req.wantTrend = true;

  // Target / threshold
  const targetM = /\b(?:target|batas|ambang|threshold|limit|sasaran)\s*(?:sebesar|=|:|di|adalah|sekitar)?\s*(\d+(?:[.,]\d+)?)/.exec(text);
  if (targetM) {
    req.targetValue = parseFloat(targetM[1].replace(",", "."));
    matched.push(`target ${req.targetValue}`);
    text = text.replace(targetM[0], " ");
  }

  // Number format
  if (/\b(rupiah|rp|idr)\b/.test(text)) req.numberFormat = "currency_idr";
  else if (/\b(dalam persen|persen|%)/.test(text) && !/\b(persentase)\b/.test(text)) req.numberFormat = "percent";
  else if (/\b(ringkas|singkat|compact|ribu|juta|miliar)\b/.test(text)) req.numberFormat = "compact";

  // Group-by capture ("per X", "berdasarkan X", "by X")
  const grpRe = /\b(?:per|berdasarkan|berdasar|menurut|by|tiap|setiap|untuk setiap|masing[- ]masing|group by)\s+([a-z0-9_]+(?:\s+[a-z0-9_]+){0,2})/g;
  let captureRemoved = text;
  let gm: RegExpExecArray | null;
  const groupCaptures: string[] = [];
  while ((gm = grpRe.exec(text)) !== null) {
    const words = gm[1].split(/\s+/);
    const cut = words.findIndex((w) => STOP_AFTER_CAPTURE.has(w));
    const kept = cut === -1 ? words : words.slice(0, cut);
    if (kept.length > 0) groupCaptures.push(kept.join(" "));
  }

  let groupCol: SchemaCol | undefined;
  const groupMetricCols: SchemaCol[] = [];
  for (const cap of groupCaptures) {
    const firstWord = cap.split(/\s+/)[0];
    if (GRANULARITY_WORDS[firstWord] && !req.granularity) {
      req.granularity = GRANULARITY_WORDS[firstWord];
      matched.push(`per ${firstWord} → granularitas ${req.granularity}`);
      captureRemoved = captureRemoved.replace(cap, " ");
      continue;
    }
    let resolved: Ref | undefined;
    const words = cap.split(/\s+/);
    for (let n = words.length; n >= 1 && !resolved; n--) {
      const refs = findColumnRefs(words.slice(0, n).join(" "), ctx.columns, lexicon);
      resolved = refs[0];
    }
    if (!resolved) {
      unmatched.push(cap);
      continue;
    }
    if (isNumericColumn(resolved.col)) groupMetricCols.push(resolved.col);
    else if (!groupCol) {
      groupCol = resolved.col;
      matched.push(`per ${cap} → ${resolved.col.name}`);
    }
    captureRemoved = captureRemoved.replace(cap, " ");
  }

  // Remaining column references (outside "per X" captures)
  const refs = findColumnRefs(captureRemoved, ctx.columns, lexicon);
  const metricCols: SchemaCol[] = [...groupMetricCols];
  const categoryRefs: SchemaCol[] = [];
  const dateRefs: SchemaCol[] = [];
  for (const r of refs) {
    if (isDateColumn(r.col)) dateRefs.push(r.col);
    else if (isNumericColumn(r.col)) {
      if (!metricCols.some((m) => m.name === r.col.name)) metricCols.push(r.col);
    } else if (!categoryRefs.some((c) => c.name === r.col.name)) categoryRefs.push(r.col);
  }

  // Row-count intent: "jumlah transaksi", "berapa banyak pelanggan"
  const countNounRe = new RegExp(`\\b(?:jumlah|banyak(?:nya)?|berapa(?: banyak)?|total|count|hitung)\\s+(?:${COUNT_NOUNS})\\b`);
  const countNounRef = refs.find((r) => isCategoryColumn(r.col));
  if (countNounRe.test(text) || (/\b(?:jumlah|banyaknya|berapa banyak|count|hitung)\b/.test(text) && metricCols.length === 0 && categoryRefs.length > 0 && !groupCol && !req.chart)) {
    if (metricCols.length === 0) {
      req.countRows = true;
      matched.push("jumlah baris/entitas → COUNT(*)");
      if (countNounRef) {
        const idx = categoryRefs.findIndex((c) => c.name === countNounRef.col.name);
        if (idx >= 0) categoryRefs.splice(idx, 1);
      }
    }
  }

  // Aggregation word
  for (const a of AGG_PATTERNS) {
    if (a.re.test(text)) {
      // "total" next to a count noun is handled above as countRows
      if (a.agg === "SUM" && req.countRows) continue;
      if (a.agg === "COUNT") req.countRows = metricCols.length === 0 ? true : req.countRows;
      req.aggregation = a.agg;
      break;
    }
  }
  if (req.countRows && !req.aggregation) req.aggregation = "COUNT";

  req.metrics = metricCols.map((c) => c.name);
  if (req.metrics.length > 0) {
    matched.push(
      `${req.metrics.join(" & ")}${req.aggregation ? ` → ${req.aggregation}` : ""}`
    );
  }

  // Group-by fallback from loose category references ("top 5 produk")
  if (!groupCol && categoryRefs.length > 0) {
    const wantsGroup = req.topN || req.chart === "BAR" || req.chart === "PIE" || req.horizontal;
    if (wantsGroup) {
      groupCol = categoryRefs[0];
      matched.push(`${groupCol.name} sebagai pengelompokan`);
    }
  }
  if (groupCol) req.groupBy = groupCol.name;

  // Date column mentioned + no explicit granularity → trend
  if (dateRefs.length > 0 && !req.groupBy && !req.chart) req.wantTrend = true;
  if (req.granularity) req.wantTrend = req.wantTrend ?? !req.groupBy;

  // Combo vs multi-line
  if (req.chart === "LINE" && req.metrics.length >= 2 && /\b(vs|versus|dibanding|dibandingkan|bandingkan|dengan|combo)\b/.test(text)) {
    req.chart = "COMBO";
  }

  // Infer chart if none provided
  if (!req.chart) {
    if (req.wantTrend || req.granularity) req.chart = req.metrics.length >= 2 && req.metrics.length <= 3 ? "LINE" : "LINE";
    else if (req.groupBy) req.chart = "BAR";
    else if (req.metrics.length > 0 || req.countRows) req.chart = "KPI";
  }

  // Drop clauses that carry no signal at all
  const residue = text.replace(FILLER_RE, " ").replace(/\s+/g, " ").trim();
  const hasSignal =
    req.chart || req.metrics.length > 0 || req.groupBy || req.granularity || req.countRows || req.topN;
  if (!hasSignal) {
    if (residue.length > 3 && !/^(dan|and|serta|juga)$/.test(residue)) {
      // keep residue for diagnostics only if it looks like a column phrase
      const maybe = residue.split(" ").filter((w) => w.length >= 4);
      for (const w of maybe) if (!unmatched.includes(w)) unmatched.push(w);
    }
    return null;
  }
  return req;
}

/* ───────────────────────── Public API ───────────────────────── */

export function parsePromptIntent(prompt: string, ctx: ParserContext): PromptIntent {
  const raw = String(prompt ?? "");
  const intent: PromptIntent = {
    raw,
    requests: [],
    filters: [],
    exclude: [],
    matched: [],
    unmatched: [],
    isEmpty: true,
  };
  if (!raw.trim() || ctx.columns.length === 0) return intent;

  const lexicon = buildLexicon(ctx.columns);
  const now = ctx.now ?? new Date();

  let text = wordsToDigits(raw.toLowerCase().replace(/\s+/g, " ").trim());

  // exclusions ("tanpa tabel")
  let ex: RegExpExecArray | null;
  EXCLUDE_RE.lastIndex = 0;
  while ((ex = EXCLUDE_RE.exec(text)) !== null) {
    const chart = EXCLUDE_MAP[ex[1]];
    if (chart && !intent.exclude.includes(chart)) {
      intent.exclude.push(chart);
      intent.matched.push(`tanpa ${chart}`);
    }
  }
  text = text.replace(EXCLUDE_RE, " ");

  const dr = extractDateRange(text, now);
  text = dr.text;
  if (dr.range) {
    intent.dateRange = dr.range;
    intent.matched.push(`periode: ${dr.range.label}`);
  }

  const fl = extractFilters(text, ctx, lexicon, intent.matched);
  text = fl.text;
  intent.filters = fl.filters;

  // Parse clauses; merge "bare metric" clauses into the next visual clause.
  const clauses = splitClauses(text);
  const requests: RequestIntent[] = [];
  let carry = "";
  const isBare = (c: string): boolean => {
    const t = c.toLowerCase();
    return (
      !CHART_PATTERNS.some((p) => p.re.test(t)) &&
      !/\b(per|tiap|setiap|berdasarkan|top|teratas|terbawah)\b/.test(t) &&
      !GRANULARITY_PATTERNS.some((g) => g.re.test(t))
    );
  };

  for (const clause of clauses) {
    if (isBare(clause) && !/\b(jumlah|banyak|berapa|count|hitung)\b/.test(clause)) {
      carry = carry ? `${carry} ${clause}` : clause;
      continue;
    }
    const withCarry = carry ? `${carry} ${clause}` : clause;
    carry = "";
    const req = parseClause(withCarry, ctx, lexicon, intent.matched, intent.unmatched);
    if (req) requests.push(req);
  }
  if (carry) {
    const req = parseClause(carry, ctx, lexicon, intent.matched, intent.unmatched);
    if (req) requests.push(req);
  }

  intent.requests = requests.filter((r) => !(r.chart && intent.exclude.includes(r.chart)));
  intent.isEmpty =
    intent.requests.length === 0 && !intent.dateRange && intent.filters.length === 0;
  intent.matched = Array.from(new Set(intent.matched));
  intent.unmatched = Array.from(new Set(intent.unmatched)).slice(0, 6);
  return intent;
}

/** Utility for callers that only need to know if a prompt can be acted on. */
export function describeIntent(intent: PromptIntent): string {
  if (intent.isEmpty) return "";
  const parts = intent.matched.slice(0, 8);
  return parts.join("; ");
}

export { normalizeIdent };
