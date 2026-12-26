// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { detectState, listMigrations, BASELINE } = require("../../scripts/db-migrate.js");

const root = path.resolve(__dirname, "../..");

describe("db-migrate state detection", () => {
  it("fresh when the public schema is empty or has no app tables", () => {
    expect(detectState([])).toBe("fresh");
    expect(detectState(["something_else"])).toBe("fresh");
  });

  it("legacy when app tables exist without _prisma_migrations (created by db push)", () => {
    expect(detectState(["User", "Tenant", "Pipeline"])).toBe("legacy");
  });

  it("managed when _prisma_migrations exists", () => {
    expect(detectState(["_prisma_migrations", "User"])).toBe("managed");
  });
});

describe("migration files", () => {
  it("ships the baseline migration the runner marks as applied", () => {
    expect(BASELINE).toBe("0_init");
    expect(fs.existsSync(path.join(root, "prisma/migrations", BASELINE, "migration.sql"))).toBe(true);
    expect(fs.readFileSync(path.join(root, "prisma/migrations/migration_lock.toml"), "utf8")).toContain("postgresql");
  });

  it("migrations together create one table per Prisma model", () => {
    const schema = fs.readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
    const models = (schema.match(/^model\s+\w+/gm) || []).length;
    const names = listMigrations();
    expect(names[0]).toBe(BASELINE);
    const sql = names.map((n: string) => fs.readFileSync(path.join(root, "prisma/migrations", n, "migration.sql"), "utf8")).join("\n");
    expect((sql.match(/CREATE TABLE/g) || []).length).toBe(models);
  });

  it("container entrypoint no longer uses destructive db push", () => {
    const entry = fs.readFileSync(path.join(root, "docker-entrypoint.sh"), "utf8");
    expect(entry).not.toContain("accept-data-loss");
    expect(entry).toContain("scripts/db-migrate.js");
    const runner = fs.readFileSync(path.join(root, "scripts/db-migrate.js"), "utf8");
    expect(runner).not.toMatch(/db["'],\s*["']push["'][^\n]*accept-data-loss/);
  });
});
