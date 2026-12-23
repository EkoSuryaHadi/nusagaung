import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export type Role = "ADMIN" | "ANALYST" | "VIEWER";

export interface SessionData {
  id: number;
  userId: number;
  name: string;
  email: string;
  role: Role;
  tenantId?: number;
  tenantName?: string;
  tenantSlug?: string;
}

export const COOKIE_NAME = "gaung_session";
const SESSION_TTL = 60 * 60 * 24 * 7; // 7 days
const SHORT_SESSION_TTL = 60 * 60 * 24; // 1 day, when "remember me" is off

export function isHttpsRequest(request?: Request): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (!request) return process.env.NODE_ENV === "production";
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Without `remember`, the cookie has no maxAge, so the browser drops it when it closes. */
export function getSessionCookieOptions(request?: Request, remember = true) {
  return {
    httpOnly: true,
    secure: isHttpsRequest(request),
    sameSite: "lax" as const,
    path: "/",
    ...(remember ? { maxAge: SESSION_TTL } : {}),
  };
}

function getSecret(): Uint8Array {
  const isProdRuntime =
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build";

  const rawSecret = process.env.SESSION_SECRET;
  if (isProdRuntime) {
    if (!rawSecret || rawSecret.length < 32) {
      throw new Error(
        "[SECURITY] SESSION_SECRET must be configured with at least 32 characters in production."
      );
    }
    return new TextEncoder().encode(rawSecret);
  }

  const envSecret = rawSecret || "gaungnusa-enterprise-secret-key-32-chars-minimum";
  const validSecret =
    envSecret.length >= 32
      ? envSecret
      : envSecret + "-gaungnusa-padding-key-minimum-32-characters";
  return new TextEncoder().encode(validSecret);
}

export async function signSession(data: SessionData, remember = true): Promise<string> {
  return await new SignJWT(data as unknown as JWTPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${remember ? SESSION_TTL : SHORT_SESSION_TTL}s`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionData | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    if (typeof payload.id !== "number" || typeof payload.role !== "string") return null;
    return {
      id: payload.id as number,
      userId: payload.id as number,
      name: (payload.name as string) || "",
      email: (payload.email as string) || "",
      role: payload.role as Role,
      tenantId: payload.tenantId as number | undefined,
      tenantName: payload.tenantName as string | undefined,
      tenantSlug: payload.tenantSlug as string | undefined,
    };
  } catch {
    return null;
  }
}

export async function setSession(data: SessionData): Promise<void> {
  const token = await signSession(data);
  const c = await cookies();
  c.set(COOKIE_NAME, token, getSessionCookieOptions());
}

/**
 * Extract token from: cookie (priority) OR Authorization: Bearer header (fallback)
 */
async function getToken(): Promise<string | null> {
  // 1. Try Authorization header first (explicit, set by authFetch)
  try {
    const h = await headers();
    const authHeader = h.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      return authHeader.slice(7);
    }
  } catch {
    // headers() might throw in some contexts
  }

  // 2. Fallback to cookie
  try {
    const c = await cookies();
    const cookie = c.get(COOKIE_NAME);
    if (cookie?.value) return cookie.value;
  } catch {
    // cookies() might throw outside Next.js request store (e.g. unit tests)
  }

  return null;
}

export async function getSession(): Promise<SessionData | null> {
  const token = await getToken();
  if (!token) return null;
  return await verifySessionToken(token);
}

export async function destroySession(): Promise<void> {
  const c = await cookies();
  c.delete(COOKIE_NAME);
}
