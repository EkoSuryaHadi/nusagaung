import { describe, it, expect } from "vitest";
import { normalizeDbEngine, sanitizeSqlIdent } from "../remote-db";

describe("Remote DB Connector (PostgreSQL & MySQL/MariaDB)", () => {
  it("normalizes postgresql, postgres, pg, mysql, and mariadb engine names", () => {
    expect(normalizeDbEngine("postgresql")).toBe("postgresql");
    expect(normalizeDbEngine("postgres")).toBe("postgresql");
    expect(normalizeDbEngine("pg")).toBe("postgresql");
    expect(normalizeDbEngine(undefined)).toBe("postgresql");

    expect(normalizeDbEngine("mysql")).toBe("mysql");
    expect(normalizeDbEngine("MariaDB")).toBe("mysql");

    expect(normalizeDbEngine("clickhouse")).toBe("clickhouse");
    expect(normalizeDbEngine("CH")).toBe("clickhouse");
  });

  it("rejects unsupported database engine names", () => {
    expect(() => normalizeDbEngine("oracle")).toThrow(/belum didukung/i);
  });

  it("sanitizes SQL identifiers cleanly and rejects empty/symbol-only inputs", () => {
    expect(sanitizeSqlIdent("orders_2026", "Table")).toBe("orders_2026");
    expect(sanitizeSqlIdent("orders; DROP TABLE x;--", "Table")).toBe("ordersDROPTABLEx");
    expect(() => sanitizeSqlIdent(";;--", "Table")).toThrow(/tidak valid/i);
  });
});
