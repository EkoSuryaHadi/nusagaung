// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { signSession } from "../auth";
import { getStoredAuth, storeAuth } from "../auth-client";
import { proxy } from "../../proxy";

const session = { id: 1, userId: 1, name: "A", email: "a@example.test", role: "ADMIN" as const, tenantId: 1 };

describe("session token stays in the HttpOnly cookie", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("never writes a token to localStorage and strips a legacy one", () => {
    storeAuth(session);
    expect(store.get("gaung_auth")).not.toContain("token");

    store.set("gaung_auth", JSON.stringify({ token: "legacy.jwt", session, ts: Date.now() }));
    expect(getStoredAuth()?.session.userId).toBe(1);
    expect(store.get("gaung_auth")).not.toContain("legacy.jwt");
  });

  it("refuses cookie-authenticated writes from another site", async () => {
    const token = await signSession(session);
    const call = (method: string, headers: Record<string, string>) =>
      proxy(new NextRequest("http://localhost:3000/api/sources", { method, headers }));
    const cookie = `gaung_session=${token}`;

    for (const site of ["cross-site", "same-site"]) {
      expect((await call("POST", { cookie, "sec-fetch-site": site })).status).toBe(403);
    }
    expect((await call("POST", { cookie, "sec-fetch-site": "same-origin" })).status).toBe(200);
    expect((await call("GET", { cookie, "sec-fetch-site": "cross-site" })).status).toBe(200);
    expect((await call("POST", { authorization: `Bearer ${token}`, "sec-fetch-site": "cross-site" })).status).toBe(200);
  });
});
