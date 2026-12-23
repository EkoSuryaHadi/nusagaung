// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ $queryRawUnsafe: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: db, prisma: db }));

import { validateSafeLakehouseSelect } from "../ai-sql-guard";
import { prepareLakehouseSql } from "../lakehouse-query";
import { runReadOnlyQuery } from "../readonly-query";
import { renderMarkdown } from "../chat-markdown";

const allowed = ["gold.customers", "gold.sales"];

afterEach(() => {
  vi.unstubAllEnvs();
  db.$queryRawUnsafe.mockReset();
});

describe("guard bypasses", () => {
  it.each([
    ["quote inside an alias", `SELECT 1 AS "a'", u.* FROM public."User" u WHERE 'x' = 'x'`],
    ["escape string", `SELECT E'\\'' AS a, u.* FROM public."User" u WHERE 'x' = 'x'`],
    ["dollar quoting", `SELECT $$'$$, u.* FROM public."User" u WHERE 'x' = 'x'`],
    ["table_to_xml", `SELECT table_to_xml('public."User"', true, false, '')`],
    ["unlisted function", `SELECT repeat('a', 1000000000)`],
    ["reg* cast", `SELECT 'public."User"'::regclass`],
    ["CTE shadowing outside its scope", `SELECT * FROM (WITH "User" AS (SELECT 1) SELECT * FROM "User") a, "User" b`],
    ["CTE reading its own name", `WITH "User" AS (SELECT * FROM "User") SELECT * FROM "User"`],
    ["writing CTE", `WITH d AS (DELETE FROM gold.sales RETURNING *) SELECT * FROM d`],
    ["SELECT INTO", `SELECT * INTO gold.copy FROM gold.sales`],
    ["row locking", `SELECT * FROM gold.sales FOR UPDATE`],
  ])("rejects %s", async (_name, sql) => {
    expect((await validateSafeLakehouseSelect(sql, allowed)).safe).toBe(false);
  });

  it("still accepts ordinary analytics SQL", async () => {
    const sql = `WITH m AS (SELECT date_trunc('month', sold_at) AS bulan, SUM(amount)::numeric AS total FROM gold.sales WHERE sold_at >= now() - interval '1 year' GROUP BY 1) SELECT bulan, round(total, 2), EXTRACT(year FROM bulan), trim(' x '), rank() OVER (ORDER BY total DESC) FROM m LIMIT 10`;
    expect(await validateSafeLakehouseSelect(sql, allowed)).toMatchObject({ safe: true });
  });
});

describe("PII masking at the source", () => {
  const columns = [
    { column_name: "kota", data_type: "text" },
    { column_name: "email", data_type: "text" },
  ];

  it("replaces the table for non-admins, so aliases cannot reveal PII", async () => {
    db.$queryRawUnsafe.mockResolvedValue(columns);
    const res = await prepareLakehouseSql(`SELECT 'é' AS "é", c.email AS x FROM gold.customers c`, allowed, "VIEWER");

    expect(res.sanitizedSql).toContain(`FROM (SELECT "kota", CASE WHEN "email" IS NULL`);
    expect(res.sanitizedSql).toMatch(/AS "email" FROM "gold"\."customers"\) c$/);
    expect(res.sanitizedSql).not.toContain("gold.customers");
  });

  it("keeps the table name usable when there is no alias", async () => {
    db.$queryRawUnsafe.mockResolvedValue(columns);
    const res = await prepareLakehouseSql("SELECT * FROM gold.customers WHERE kota = 'Bogor'", allowed, "ANALYST");

    expect(res.sanitizedSql).toMatch(/\) AS "customers" WHERE kota = 'Bogor'$/);
  });

  it("leaves SQL untouched for ADMIN", async () => {
    const res = await prepareLakehouseSql("SELECT email FROM gold.customers", allowed, "ADMIN");

    expect(res.sanitizedSql).toBe("SELECT email FROM gold.customers");
    expect(db.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  it("fails closed when the columns are unknown", async () => {
    db.$queryRawUnsafe.mockResolvedValue([]);
    await expect(prepareLakehouseSql("SELECT * FROM gold.customers", allowed, "VIEWER")).rejects.toThrow();
  });
});

describe("read-only role", () => {
  it("is mandatory in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AI_DATABASE_URL", "");
    await expect(runReadOnlyQuery("SELECT 1")).rejects.toThrow(/AI_DATABASE_URL/);
  });
});

describe("chat rendering", () => {
  it("escapes HTML quoted from lakehouse data", () => {
    const html = renderMarkdown('**Nama:** <img src=x onerror="alert(1)">\n```\n<b>x</b>\n```');

    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("<strong>Nama:</strong>");
  });
});
