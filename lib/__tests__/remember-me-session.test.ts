// @vitest-environment node
import { describe, it, expect } from "vitest";
import { decodeJwt } from "jose";
import { getSessionCookieOptions, signSession } from "@/lib/auth";

const session = { id: 1, userId: 1, name: "A", email: "a@example.test", role: "ANALYST" as const, tenantId: 1 };
const lifetime = async (remember?: boolean) => {
  const { exp, iat } = decodeJwt(await signSession(session, remember));
  return (exp ?? 0) - (iat ?? 0);
};

describe("ingat saya", () => {
  it("menyimpan sesi 7 hari sesuai teks di halaman login", async () => {
    expect(getSessionCookieOptions(undefined, true)).toHaveProperty("maxAge", 7 * 24 * 3600);
    expect(await lifetime(true)).toBe(7 * 24 * 3600);
  });

  it("memakai cookie sesi dan token 1 hari saat tidak dicentang", async () => {
    expect(getSessionCookieOptions(undefined, false)).not.toHaveProperty("maxAge");
    expect(await lifetime(false)).toBe(24 * 3600);
  });
});
