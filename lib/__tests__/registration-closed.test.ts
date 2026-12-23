// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { db } = vi.hoisted(() => ({
  db: {
    user: { count: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    tenant: { findFirst: vi.fn(), create: vi.fn() },
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db, default: db }));

import { GET, POST } from "@/app/api/auth/register/route";

const register = () =>
  POST(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email: "new@example.test", password: "not-a-real-password" }),
    })
  );

beforeEach(() => vi.resetAllMocks());

describe("registration", () => {
  it("is refused once any account exists", async () => {
    db.user.count.mockResolvedValue(1);

    expect((await register()).status).toBe(403);
    expect(await (await GET()).json()).toEqual({ open: false });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("is open for the first account only", async () => {
    db.user.count.mockResolvedValue(0);

    expect(await (await GET()).json()).toEqual({ open: true });
  });
});
