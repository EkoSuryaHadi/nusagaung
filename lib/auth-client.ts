"use client";

const STORAGE_KEY = "gaung_auth";

interface StoredAuth {
  session: {
    id: number;
    userId: number;
    name: string;
    email: string;
    role: string;
    tenantId?: number;
    tenantSlug?: string;
  };
  ts: number;
}

/**
 * The session token lives only in the HttpOnly cookie, out of reach of scripts.
 * localStorage holds display data (name, role) for the UI; the server never trusts it.
 */
export function storeAuth(session: StoredAuth["session"]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ session, ts: Date.now() }));
}

export function getStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as StoredAuth & { token?: string };
    // Expire after 7 days
    if (Date.now() - data.ts > 7 * 24 * 60 * 60 * 1000) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (data.token) {
      // Left over from before the token moved to the cookie only.
      delete data.token;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
    return data;
  } catch {
    return null;
  }
}

export function clearAuth() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

export function logoutClient() {
  clearAuth();
  if (typeof window !== "undefined") {
    fetch("/api/auth/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => {
        window.location.href = "/login";
      });
  }
}

/**
 * Fetch wrapper for protected API calls. The browser attaches the session cookie;
 * a 401 means that session is gone, so send the user back to the login page.
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, options);
  if (res.status === 401 && typeof window !== "undefined") {
    clearAuth();
    window.location.href = "/login";
  }
  return res;
}
