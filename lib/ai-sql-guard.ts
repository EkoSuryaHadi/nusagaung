/* eslint-disable @typescript-eslint/no-explicit-any -- walks the untyped parser AST */
// Server only (loads the PostgreSQL parser). Kept out of queryGuard.ts, which the client imports.
import { parse } from "libpg-query";
import { VALID_LAYERS } from "@/lib/queryGuard";

// ── Strict Lakehouse AI SQL Guard (P0-2) ─────────────────────────────
//
// Decisions are made on the syntax tree produced by PostgreSQL's own parser, never on the
// raw text, so quoting tricks cannot make the guard and the database disagree. Anything that
// is not explicitly allowed (statement kind, function, cast target, table) is rejected.

/** Functions AI / user SQL may call. Add only side-effect free ones that cannot read other relations. */
const ALLOWED_SQL_FUNCTIONS = new Set([
  // aggregates & window
  "count", "sum", "avg", "min", "max", "stddev", "stddev_pop", "stddev_samp", "variance",
  "var_pop", "var_samp", "corr", "covar_pop", "covar_samp", "percentile_cont", "percentile_disc",
  "mode", "string_agg", "array_agg", "bool_and", "bool_or", "every", "row_number", "rank",
  "dense_rank", "percent_rank", "cume_dist", "ntile", "lag", "lead", "first_value",
  "last_value", "nth_value",
  // numeric
  "abs", "ceil", "ceiling", "floor", "round", "trunc", "mod", "power", "sqrt", "exp", "ln",
  "log", "sign", "width_bucket",
  // text
  "lower", "upper", "initcap", "length", "char_length", "btrim", "ltrim", "rtrim", "substring",
  "substr", "left", "right", "position", "strpos", "replace", "split_part", "concat",
  "concat_ws", "starts_with", "regexp_replace", "like_escape", "similar_to_escape",
  // date & time
  "now", "date_trunc", "date_part", "extract", "age", "to_char", "to_date", "to_number",
  "to_timestamp", "make_date", "timezone", "overlaps",
  // misc
  "unnest", "array_length", "cardinality",
]);

/** Cast targets. Excludes the reg* types, which resolve object names from strings. */
const ALLOWED_SQL_TYPES = new Set([
  "int2", "int4", "int8", "float4", "float8", "numeric", "bool", "text", "varchar", "bpchar",
  "char", "date", "time", "timetz", "timestamp", "timestamptz", "interval", "uuid", "json", "jsonb",
]);

export interface LakehouseTableRef {
  schema: string;
  table: string;
  /** Byte offset of the `schema.table` name inside `sanitizedSql`. */
  location: number;
  hasAlias: boolean;
}

export interface LakehouseSqlValidationResult {
  safe: boolean;
  reason?: string;
  sanitizedSql?: string;
  tableRefs?: LakehouseTableRef[];
}

class Rejected extends Error {}

function nameParts(nodes: any[] | undefined): string[] {
  return (nodes ?? []).map((n) => String(n?.String?.sval ?? ""));
}

/** Accepts `name` or `pg_catalog.name` (the parser adds the latter for SQL syntax such as EXTRACT). */
function builtinName(nodes: any[] | undefined): string | null {
  const parts = nameParts(nodes);
  if (parts.length === 1) return parts[0];
  if (parts.length === 2 && parts[0] === "pg_catalog") return parts[1];
  return null;
}

/**
 * Strictly validates an AI-generated or user-supplied SQL query before execution
 * against PostgreSQL via `$queryRawUnsafe`.
 *
 * Enforces:
 * 1. Exactly one SELECT (optionally with CTEs), without comments, INTO or locking clauses.
 * 2. Only allowlisted functions and cast types.
 * 3. Every table is a CTE visible at that point, or an explicit `<layer>.<table>` belonging
 *    to `allowedTables` for the current tenant.
 */
export async function validateSafeLakehouseSelect(
  sql: string,
  allowedTables: Iterable<string>
): Promise<LakehouseSqlValidationResult> {
  if (typeof sql !== "string" || !sql.trim()) {
    return { safe: false, reason: "Query SQL tidak boleh kosong." };
  }

  // Strip optional trailing semicolon and whitespace
  const trimmed = sql.trim().replace(/;\s*$/, "").trim();

  // Comments are never needed here, and a trailing one would swallow an appended LIMIT.
  if (trimmed.includes("--") || trimmed.includes("/*")) {
    return { safe: false, reason: "Query ditolak: komentar SQL (-- atau /* */) tidak diizinkan." };
  }

  let statements: any[];
  try {
    statements = ((await parse(trimmed)) as any).stmts ?? [];
  } catch {
    return { safe: false, reason: "Query ditolak: SQL tidak dapat diurai." };
  }
  if (statements.length !== 1) {
    return { safe: false, reason: "Query ditolak: multi-statement SQL (;) tidak diizinkan." };
  }
  if (!statements[0]?.stmt?.SelectStmt) {
    return { safe: false, reason: "Query ditolak: hanya perintah SELECT atau WITH baca-saja yang diizinkan." };
  }

  const allowed = new Set([...allowedTables].map((t) => t.toLowerCase().trim()));
  const tableRefs: LakehouseTableRef[] = [];

  const checkTable = (ref: any, ctes: ReadonlySet<string>) => {
    const table = String(ref.relname ?? "");
    const schema = ref.schemaname ? String(ref.schemaname) : "";
    if (ref.catalogname) throw new Rejected(`referensi tabel "${table}" tidak valid.`);
    if (!schema) {
      if (ctes.has(table)) return;
      // Unqualified names could resolve to the `public` schema.
      throw new Rejected(`tabel "${table}" harus menyertakan schema layer (bronze/silver/gold) yang valid.`);
    }
    if (!VALID_LAYERS.has(schema)) {
      throw new Rejected(`schema "${schema}" tidak diizinkan. Hanya bronze, silver, atau gold.`);
    }
    const qualified = `${schema}.${table.toLowerCase()}`;
    if (!allowed.has(qualified)) {
      throw new Rejected(`tabel "${qualified}" tidak terdaftar untuk tenant Anda.`);
    }
    tableRefs.push({ schema, table, location: ref.location ?? 0, hasAlias: Boolean(ref.alias) });
  };

  const walk = (node: any, ctes: ReadonlySet<string>): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, ctes);
      return;
    }
    if (!node || typeof node !== "object") return;

    // A CTE is visible to later CTEs and to the query body; to itself only when RECURSIVE.
    let scope = ctes;
    if (node.withClause) {
      const list: any[] = node.withClause.ctes ?? [];
      const visible = new Set(ctes);
      if (node.withClause.recursive) {
        for (const c of list) visible.add(String(c.CommonTableExpr?.ctename));
      }
      for (const c of list) {
        walk(c, new Set(visible));
        visible.add(String(c.CommonTableExpr?.ctename));
      }
      scope = visible;
    }

    for (const [key, value] of Object.entries<any>(node)) {
      if (key === "withClause") continue;
      if (key.endsWith("Stmt") && key !== "SelectStmt") {
        throw new Rejected("hanya perintah SELECT baca-saja yang diizinkan.");
      }
      if (key === "intoClause" || key === "lockingClause") {
        throw new Rejected("SELECT INTO dan FOR UPDATE tidak diizinkan.");
      }
      if (key === "RangeVar") checkTable(value, scope);
      if (key === "FuncCall") {
        const fn = builtinName(value.funcname);
        if (!fn || !ALLOWED_SQL_FUNCTIONS.has(fn)) {
          throw new Rejected(`fungsi "${nameParts(value.funcname).join(".")}" tidak diizinkan.`);
        }
      }
      if (key === "typeName") {
        const type = builtinName(value.names);
        if (!type || !ALLOWED_SQL_TYPES.has(type)) {
          throw new Rejected(`tipe data "${nameParts(value.names).join(".")}" tidak diizinkan.`);
        }
      }
      walk(value, scope);
    }
  };

  try {
    walk(statements[0].stmt, new Set());
  } catch (err) {
    if (err instanceof Rejected) return { safe: false, reason: `Query ditolak: ${err.message}` };
    throw err;
  }

  return { safe: true, sanitizedSql: trimmed, tableRefs };
}
