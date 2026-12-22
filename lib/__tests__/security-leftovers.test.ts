import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $executeRawUnsafe: vi.fn((sql: string) => sql),
  $queryRawUnsafe: vi.fn((sql: string) => sql),
  $transaction: vi.fn(async (ops: unknown[]) => [0, 0, [{ n: 1 }], ops]),
}));
vi.mock("@/lib/prisma", () => ({ default: db, prisma: db }));

import { runReadOnlyQuery } from "../readonly-query";
import {
  assertSafeDbHost,
  assertSafeOutboundUrl,
  isCloudMetadataIp,
  isPrivateOrReservedIp,
} from "../ssrf-guard";
import { hashResetToken } from "../reset-token";
import { isPasswordTooShort } from "../password-policy";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AI queries", () => {
  it("run inside a read-only transaction with a statement timeout", async () => {
    const rows = await runReadOnlyQuery("SELECT 1 AS n");

    expect(rows).toEqual([{ n: 1 }]);
    expect(db.$executeRawUnsafe.mock.calls.map((c) => c[0])).toEqual([
      "SET TRANSACTION READ ONLY",
      "SET LOCAL statement_timeout = 15000",
    ]);
    expect(db.$queryRawUnsafe).toHaveBeenCalledWith("SELECT 1 AS n");
  });
});

describe("SSRF guard", () => {
  it("recognises IPv4-mapped IPv6 in the hex form produced by new URL()", async () => {
    expect(isPrivateOrReservedIp("::ffff:7f00:1")).toBe(true);
    expect(isCloudMetadataIp("::ffff:a9fe:a9fe")).toBe(true);
    await expect(assertSafeOutboundUrl("http://[::ffff:127.0.0.1]/x")).rejects.toThrow(/diblokir/);
  });

  it("rejects database hosts that would rewrite a URL, and cloud metadata", async () => {
    for (const host of ["a.example.com/latest?x=", "user@10.0.0.1", "169.254.169.254", "[::ffff:a9fe:a9fe]"]) {
      await expect(assertSafeDbHost(host)).rejects.toThrow();
    }
  });

  it("blocks private database hosts in production unless opted in", async () => {
    await expect(assertSafeDbHost("127.0.0.1")).resolves.toBeUndefined();

    vi.stubEnv("NODE_ENV", "production");
    for (const host of ["127.0.0.1", "10.1.2.3", "postgres", "localhost."]) {
      await expect(assertSafeDbHost(host)).rejects.toThrow(/ALLOW_PRIVATE_DB_HOSTS/);
    }

    vi.stubEnv("ALLOW_PRIVATE_DB_HOSTS", "true");
    await expect(assertSafeDbHost("10.1.2.3")).resolves.toBeUndefined();
    await expect(assertSafeDbHost("169.254.169.254")).rejects.toThrow();
  });
});

describe("credentials", () => {
  it("stores a digest of the reset token, not the token", () => {
    expect(hashResetToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashResetToken("abc")).toBe(hashResetToken("abc"));
    expect(hashResetToken("abc")).not.toBe("abc");
  });

  it("requires at least 8 characters", () => {
    expect(isPasswordTooShort("1234567")).toBe(true);
    expect(isPasswordTooShort("12345678")).toBe(false);
    expect(isPasswordTooShort(undefined)).toBe(true);
  });
});
