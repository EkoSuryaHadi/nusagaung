/**
 * queryGuard.ts — centralised validation for all DuckDB query construction.
 *
 * Rules:
 *  - Layer names must be one of the three lakehouse tiers.
 *  - Identifiers (table names, column names) must be simple alphanumeric/underscore strings.
 *  - Aggregate functions are restricted to a safe whitelist.
 *  - Raw SQL strings must be SELECT-only (no DML / DDL).
 */

// ── Constants ──────────────────────────────────────────────────────────────

export const VALID_LAYERS = new Set(["bronze", "silver", "gold"]);

/**
 * Allowed aggregate functions for KPI widgets.
 * Extend this list only with safe, read-only aggregate functions.
 */
const VALID_AGG_FNS = new Set(["SUM", "AVG", "COUNT", "MIN", "MAX"]);

/**
 * Keywords that must never appear in a user-supplied SQL string.
 */
const DANGEROUS_SQL_KEYWORDS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "TRUNCATE",
  "CREATE",
  "EXEC",
  "EXECUTE",
  "GRANT",
  "REVOKE",
  "MERGE",
  "REPLACE",
  "COPY",
  "ATTACH",
  "DETACH",
  "LOAD",
  "INSTALL",
];

// ── Validators ─────────────────────────────────────────────────────────────

/**
 * Validate a lakehouse layer name.
 * Throws a TypeError if the value is not in the allowed set.
 */
export function validateLayer(layer: unknown): string {
  if (typeof layer !== "string") {
    throw new TypeError("Layer must be a string.");
  }
  const normalized = layer.toLowerCase().trim();
  if (!VALID_LAYERS.has(normalized)) {
    throw new TypeError(
      `Invalid layer "${layer}". Must be one of: ${[...VALID_LAYERS].join(", ")}.`
    );
  }
  return normalized;
}

/**
 * Validate a SQL identifier (table name or column name).
 * Allows only: letters, digits, underscores, and hyphens.
 * Rejects empty strings, names starting with a digit, and any special characters.
 *
 * Throws a TypeError if the identifier is unsafe.
 */
export function validateIdentifier(name: unknown, label = "Identifier"): string {
  if (typeof name !== "string" || name.trim() === "") {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  const trimmed = name.trim();
  // Only allow safe characters: word chars (a-z, A-Z, 0-9, _) and hyphens
  if (!/^[\w-]+$/.test(trimmed)) {
    throw new TypeError(
      `${label} "${trimmed}" contains invalid characters. Only letters, digits, underscores, and hyphens are allowed.`
    );
  }
  // Must not start with a digit
  if (/^\d/.test(trimmed)) {
    throw new TypeError(`${label} "${trimmed}" must not start with a digit.`);
  }
  return trimmed;
}

/**
 * Validate an aggregate function name for use in KPI widget queries.
 * Throws a TypeError if the function is not in the safe whitelist.
 */
export function validateAggFn(fn: unknown): string {
  if (typeof fn !== "string" || fn.trim() === "") {
    throw new TypeError("Aggregate function must be a non-empty string.");
  }
  const upper = fn.trim().toUpperCase();
  if (!VALID_AGG_FNS.has(upper)) {
    throw new TypeError(
      `Invalid aggregate function "${fn}". Must be one of: ${[...VALID_AGG_FNS].join(", ")}.`
    );
  }
  return upper;
}

/**
 * Validate that a SQL string is a read-only SELECT statement.
 * Returns true if safe, false if a dangerous keyword is detected.
 *
 * This is a defence-in-depth check — not a substitute for parameterized queries.
 */
export function isSelectOnly(sql: string): boolean {
  const trimmed = sql.trim().toUpperCase();
  if (!trimmed.startsWith("SELECT")) return false;
  // Tokenise and check for dangerous keywords
  const tokens = trimmed.replace(/[^A-Z0-9_]/g, " ").split(/\s+/);
  for (const token of tokens) {
    if (DANGEROUS_SQL_KEYWORDS.includes(token)) return false;
  }
  return true;
}

/**
 * Build a safe DuckDB query for widget data.
 * Validates all inputs before interpolation.
 *
 * @param layer  - Lakehouse layer (bronze | silver | gold)
 * @param table  - Table name
 * @param type   - Widget type (to determine query shape)
 * @param xField - Column used as X-axis / KPI measure
 * @param yField - Aggregate function name for KPI widgets
 * @param limit  - Max rows to return (default 1000)
 * @returns A validated SQL string safe to pass to queryDuckDB()
 */
export function buildWidgetQuery(
  layer: unknown,
  table: unknown,
  type: string,
  xField: unknown,
  yField: unknown,
  limit = 1000
): string {
  const safeLayer = validateLayer(layer);
  const safeTable = validateIdentifier(table, "Table name");

  if (type === "KPI" && xField && yField) {
    const safeCol = validateIdentifier(xField, "xField");
    const safeAgg = validateAggFn(yField);
    return `SELECT ${safeAgg}("${safeCol}") as "${safeCol}" FROM "${safeLayer}"."${safeTable}"`;
  }

  return `SELECT * FROM "${safeLayer}"."${safeTable}" LIMIT ${limit}`;
}

// ── Alias exports for backward compatibility ─────────────────────────
export const sanitizeIdentifier = validateIdentifier;
export const sanitizeLayer = validateLayer;
export function checkQueryGuard(sql: string): { valid: boolean; reason?: string } {
  if (!isSelectOnly(sql)) {
    return { valid: false, reason: "Unsafe SQL query detected by QueryGuard." };
  }
  return { valid: true };
}

// ── Strict Lakehouse AI SQL Guard (P0-2) ─────────────────────────────

const FORBIDDEN_SYSTEM_SCHEMAS = new Set([
  "public",
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "pg_temp",
]);

const FORBIDDEN_PG_FUNCTIONS = new Set([
  "pg_read_file",
  "pg_read_binary_file",
  "pg_ls_dir",
  "pg_stat_file",
  "pg_sleep",
  "dblink",
  "dblink_exec",
  "dblink_connect",
  "dblink_connect_u",
  "lo_import",
  "lo_export",
  "lo_get",
  "lo_put",
  "current_setting",
  "set_config",
  "pg_terminate_backend",
  "pg_cancel_backend",
  "query_to_xml",
  "pg_advisory_lock",
  "pg_advisory_xact_lock",
]);

const EXTRA_DANGEROUS_KEYWORDS = new Set([
  ...DANGEROUS_SQL_KEYWORDS,
  "INTO",
  "CALL",
  "DO",
  "SET",
  "SHOW",
  "RESET",
  "VACUUM",
  "CLUSTER",
  "LOCK",
  "LISTEN",
  "NOTIFY",
  "PREPARE",
  "DEALLOCATE",
  "SECURITY",
]);

function stripSingleQuotedLiterals(sql: string): string {
  return sql.replace(/'(?:''|[^'])*'/g, "''");
}

function unquoteIdent(ident: string): string {
  const trimmed = ident.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

export interface LakehouseSqlValidationResult {
  safe: boolean;
  reason?: string;
  sanitizedSql?: string;
}

/**
 * Strictly validates an AI-generated or user-supplied SQL query before execution
 * against PostgreSQL via `$queryRawUnsafe`.
 *
 * Enforces:
 * 1. Single SELECT / WITH statement (no comments, no stacked queries).
 * 2. No DML/DDL keywords, no dangerous PostgreSQL functions, no system schemas.
 * 3. Every referenced table in FROM / JOIN must be a declared CTE or an explicit
 *    `<layer>.<table>` belonging to `allowedTables` for the current tenant.
 */
export function validateSafeLakehouseSelect(
  sql: string,
  allowedTables: Iterable<string>
): LakehouseSqlValidationResult {
  if (typeof sql !== "string" || !sql.trim()) {
    return { safe: false, reason: "Query SQL tidak boleh kosong." };
  }

  // Strip optional trailing semicolon and whitespace
  const rawTrimmed = sql.trim().replace(/;\s*$/, "").trim();
  const withoutStrings = stripSingleQuotedLiterals(rawTrimmed);

  // 1. Block SQL comments
  if (withoutStrings.includes("--") || withoutStrings.includes("/*") || withoutStrings.includes("*/")) {
    return { safe: false, reason: "Query ditolak: komentar SQL (-- atau /* */) tidak diizinkan." };
  }

  // 2. Block multi-statement / stacked queries
  if (withoutStrings.includes(";")) {
    return { safe: false, reason: "Query ditolak: multi-statement SQL (;) tidak diizinkan." };
  }

  // 3. Must begin with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(withoutStrings)) {
    return { safe: false, reason: "Query ditolak: hanya perintah SELECT atau WITH baca-saja yang diizinkan." };
  }

  // 4. Token-level check for dangerous keywords & functions
  const tokens = withoutStrings.replace(/[^A-Za-z0-9_]/g, " ").split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const upper = tok.toUpperCase();
    const lower = tok.toLowerCase();
    if (EXTRA_DANGEROUS_KEYWORDS.has(upper)) {
      return { safe: false, reason: `Query ditolak: kata kunci "${upper}" tidak diizinkan.` };
    }
    if (FORBIDDEN_PG_FUNCTIONS.has(lower)) {
      return { safe: false, reason: `Query ditolak: fungsi sistem "${lower}" tidak diizinkan.` };
    }
  }

  // 5. Block explicit references to system schemas (e.g. public."User", pg_catalog.pg_tables)
  const schemaPrefixRegex = /(?:"([A-Za-z_][\w-]*)"|([A-Za-z_][\w-]*))\s*\./g;
  let schemaMatch: RegExpExecArray | null;
  while ((schemaMatch = schemaPrefixRegex.exec(withoutStrings)) !== null) {
    const schemaName = (schemaMatch[1] || schemaMatch[2] || "").toLowerCase();
    if (FORBIDDEN_SYSTEM_SCHEMAS.has(schemaName) || schemaName.startsWith("pg_")) {
      return {
        safe: false,
        reason: `Query ditolak: akses ke schema sistem "${schemaName}" tidak diizinkan.`,
      };
    }
  }

  // 6. Collect CTE names declared in WITH ... AS (
  const cteNames = new Set<string>();
  const cteRegex = /(?:^WITH\s+(?:RECURSIVE\s+)?|,\s*)(?:"([A-Za-z_][\w-]*)"|([A-Za-z_][\w-]*))\s*(?:\([^)]*\)\s*)?AS\s*\(/gi;
  let cteMatch: RegExpExecArray | null;
  while ((cteMatch = cteRegex.exec(withoutStrings)) !== null) {
    const cteName = (cteMatch[1] || cteMatch[2] || "").toLowerCase();
    if (cteName) cteNames.add(cteName);
  }

  // Normalize tenant's allowed tables set: "layer.tablename" (lowercase)
  const normalizedAllowed = new Set<string>();
  for (const entry of allowedTables) {
    normalizedAllowed.add(entry.toLowerCase().trim());
  }

  // 7. Extract and verify every table reference in FROM / JOIN clauses
  // Matches: FROM/JOIN [ONLY] ("schema"|"table" or schema.table)
  const tableRefRegex =
    /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?!\()((?:"[^"]+"|[A-Za-z_][\w-]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w-]*))?)/gi;

  let refMatch: RegExpExecArray | null;
  while ((refMatch = tableRefRegex.exec(withoutStrings)) !== null) {
    const rawRef = refMatch[1].trim();
    const parts = rawRef.split(/\s*\.\s*/).map(unquoteIdent);

    if (parts.length === 1) {
      const nameLower = parts[0].toLowerCase();
      // Allow CTE references
      if (cteNames.has(nameLower)) continue;
      // Reject unqualified table names (could resolve to `public` schema!)
      return {
        safe: false,
        reason: `Query ditolak: tabel "${parts[0]}" harus menyertakan schema layer (bronze/silver/gold) yang valid.`,
      };
    }

    if (parts.length === 2) {
      const layer = parts[0].toLowerCase();
      const table = parts[1].toLowerCase();
      if (!VALID_LAYERS.has(layer)) {
        return {
          safe: false,
          reason: `Query ditolak: schema "${layer}" tidak diizinkan. Hanya bronze, silver, atau gold.`,
        };
      }
      const qualified = `${layer}.${table}`;
      if (!normalizedAllowed.has(qualified)) {
        return {
          safe: false,
          reason: `Query ditolak: tabel "${qualified}" tidak terdaftar untuk tenant Anda.`,
        };
      }
    }
  }

  return { safe: true, sanitizedSql: rawTrimmed };
}
