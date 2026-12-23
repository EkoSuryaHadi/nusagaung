// @vitest-environment node
import { describe, it, expect } from "vitest";
import { validateSafeLakehouseSelect } from "../ai-sql-guard";

// Regression: tables after a comma in the FROM list (implicit cross join) used to
// skip validation, so an unqualified `"User"` resolved to public."User".
describe("validateSafeLakehouseSelect: comma-joined FROM items", () => {
  const allowed = new Set(["gold.sales", "silver.orders"]);
  const safe = async (sql: string) => (await validateSafeLakehouseSelect(sql, allowed)).safe;

  it.each([
    'SELECT * FROM gold.sales, "User"',
    'SELECT * FROM gold.sales s, "User" u',
    'SELECT * FROM gold.sales AS s, "User" AS u WHERE s.id = u.id',
    'SELECT * FROM gold.sales s, silver.orders o, "User" u',
    "SELECT * FROM gold.sales, public.\"User\"",
    "SELECT * FROM gold.sales, gold.other_tenant_table",
    "SELECT * FROM gold.sales, bronze.not_registered",
    "SELECT * FROM gold.sales,\n  \"User\"",
    "SELECT * FROM gold.sales,\"User\"",
    "SELECT * FROM gold.sales, LATERAL \"User\"",
    "SELECT * FROM gold.sales, ONLY \"User\"",
    'SELECT * FROM (SELECT * FROM gold.sales, "User") t',
    'SELECT * FROM gold.sales WHERE id IN (SELECT id FROM silver.orders o, "User" u)',
    "SELECT * FROM gold.sales, generate_series(1, 3)",
  ])("blocks %s", async (sql) => {
    expect(await safe(sql)).toBe(false);
  });

  it.each([
    "SELECT * FROM gold.sales s, silver.orders o WHERE s.id = o.id",
    'SELECT * FROM "gold"."sales" s, "silver"."orders" o LIMIT 10',
    "SELECT * FROM gold.sales s, silver.orders o ORDER BY s.id LIMIT 5",
    "SELECT * FROM gold.sales s, (SELECT id FROM silver.orders) o WHERE s.id = o.id",
    "SELECT * FROM gold.sales s, LATERAL (SELECT 1 AS x) t",
    "WITH d AS (SELECT * FROM gold.sales) SELECT * FROM d, silver.orders o",
    "SELECT a, b FROM gold.sales GROUP BY a, b",
    "SELECT COALESCE(a, b) FROM gold.sales ORDER BY a, b",
  ])("allows %s", async (sql) => {
    expect(await safe(sql)).toBe(true);
  });
});
