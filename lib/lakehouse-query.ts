/**
 * Single entry point that turns AI-generated SQL into the statement that may be executed.
 *
 * PII is masked at the source: for non-ADMIN users every referenced table is replaced by a
 * subquery that masks its PII columns. Aliases, expressions, filters and whole-row references
 * therefore only ever see masked values.
 */
import prisma from "@/lib/prisma";
import { isPIIColumn, shouldMaskForRole } from "@/lib/masking";
import { validateSafeLakehouseSelect, type LakehouseSqlValidationResult } from "@/lib/ai-sql-guard";

interface Column {
  column_name: string;
  data_type: string;
}

// Types that cannot hold an e-mail, phone, NIK or card number.
const NON_PII_TYPES = /^(boolean|real|double precision|date|time.*)$/;

// `schema.table` as written in the SQL, quoted or not.
const IDENT = String.raw`(?:"(?:[^"]|"")*"|[A-Za-z_\u0080-\uFFFF][\w$\u0080-\uFFFF]*)`;
const QUALIFIED_NAME = new RegExp(`^${IDENT}\\s*\\.\\s*${IDENT}`);

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** SQL counterpart of the maskers in lib/masking.ts; values too short to mask are hidden. */
function maskExpression(column: string, kind: "EMAIL" | "PHONE" | "NIK" | "CARD"): string {
  const v = `${quote(column)}::text`;
  const user = `split_part(${v}, '@', 1)`;
  const masked = {
    EMAIL: `CASE WHEN ${v} LIKE '%@%' THEN left(${v}, 1) || repeat('*', greatest(length(${user}) - 2, 1)) || CASE WHEN length(${user}) > 2 THEN right(${user}, 1) ELSE '' END || '@' || split_part(${v}, '@', 2) ELSE '***' END`,
    PHONE: `CASE WHEN length(${v}) >= 10 THEN left(${v}, 4) || repeat('*', greatest(length(${v}) - 8, 4)) || right(${v}, 4) ELSE '***' END`,
    NIK: `CASE WHEN length(${v}) >= 10 THEN left(${v}, 4) || repeat('*', length(${v}) - 4) ELSE '***' END`,
    CARD: `CASE WHEN length(${v}) >= 12 THEN left(${v}, 4) || '-****-****-' || right(${v}, 4) ELSE '***' END`,
  }[kind];
  return `CASE WHEN ${quote(column)} IS NULL THEN NULL ELSE ${masked} END`;
}

async function maskedSource(schema: string, table: string): Promise<string | null> {
  const columns = await prisma.$queryRawUnsafe<Column[]>(
    "SELECT column_name::text, data_type::text FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position",
    schema,
    table
  );
  // Without the column list we cannot know what to mask.
  if (columns.length === 0) throw new Error(`Tabel "${schema}.${table}" tidak ditemukan.`);

  let hasPII = false;
  const select = columns.map(({ column_name, data_type }) => {
    const kind = NON_PII_TYPES.test(data_type) ? null : isPIIColumn(column_name);
    if (!kind) return quote(column_name);
    hasPII = true;
    return `${maskExpression(column_name, kind)} AS ${quote(column_name)}`;
  });
  return hasPII ? `(SELECT ${select.join(", ")} FROM ${quote(schema)}.${quote(table)})` : null;
}

export async function prepareLakehouseSql(
  sql: string,
  allowedTables: Iterable<string>,
  role: string | null | undefined
): Promise<LakehouseSqlValidationResult> {
  const result = await validateSafeLakehouseSelect(sql, allowedTables);
  if (!result.safe || !result.sanitizedSql || !shouldMaskForRole(role)) return result;

  // Parser offsets are in bytes. Replace from the end so earlier offsets stay valid.
  let buffer = Buffer.from(result.sanitizedSql, "utf8");
  for (const ref of [...(result.tableRefs ?? [])].sort((a, b) => b.location - a.location)) {
    const source = await maskedSource(ref.schema, ref.table);
    if (!source) continue;
    const rest = buffer.subarray(ref.location).toString("utf8");
    const name = rest.match(QUALIFIED_NAME)?.[0];
    if (!name) return { safe: false, reason: "Query ditolak: referensi tabel tidak dapat disamarkan." };
    const alias = ref.hasAlias ? "" : ` AS ${quote(ref.table)}`;
    buffer = Buffer.concat([
      buffer.subarray(0, ref.location),
      Buffer.from(source + alias + rest.slice(name.length), "utf8"),
    ]);
  }
  return { ...result, sanitizedSql: buffer.toString("utf8") };
}
