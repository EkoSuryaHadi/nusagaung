import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken, COOKIE_NAME } from "@/lib/auth";
import { canMutate } from "@/lib/roles";
import {
  checkRateLimitAsync,
  getClientIdentifier,
  getClientIp,
  createRateLimitHeaders,
  RATE_LIMIT_CONFIGS,
} from "@/lib/rate-limit";

// Deny-by-default for all /api/* routes except explicit public allowlist
const PUBLIC_API_EXACT = new Set(["/api/health"]);
// /api/v1/ checks an API key itself, see lib/data-api.ts
const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/public/", "/api/v1/"];

function isPublicApiRoute(pathname: string, method: string): boolean {
  if (PUBLIC_API_EXACT.has(pathname)) return true;
  if (PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
  // Stream ingest supports X-Ingest-Key OR session (validated inside the route handler)
  if (pathname === "/api/sources/stream-ingest" && method === "POST") return true;
  return false;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// POST endpoints that only run read-only queries; safe for VIEWER.
const VIEWER_SAFE_POST_EXACT = new Set(["/api/tanya-data", "/api/copilot/chat"]);
const VIEWER_SAFE_POST_PATTERNS = [/^\/api\/dashboards\/[^/]+\/(?:data|drilldown)$/];

function isViewerSafeWrite(pathname: string, method: string): boolean {
  if (method !== "POST") return false;
  if (VIEWER_SAFE_POST_EXACT.has(pathname)) return true;
  return VIEWER_SAFE_POST_PATTERNS.some((re) => re.test(pathname));
}

// Unauthenticated credential endpoints: throttle per client IP, plus a global ceiling so a
// spoofed X-Forwarded-For (no trusted proxy in front) cannot bypass the per-IP budget.
const THROTTLED_AUTH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
]);
const GLOBAL_AUTH_LIMIT = {
  windowMs: 60 * 1000,
  maxRequests: parseInt(process.env.AUTH_GLOBAL_RATE_LIMIT || "120", 10),
};

function tooManyRequests(result: { remaining: number; resetTime: number; retryAfter?: number }) {
  return NextResponse.json(
    {
      error: "Too Many Requests",
      message: `Rate limit exceeded. Try again in ${result.retryAfter} seconds.`,
      retryAfter: result.retryAfter,
    },
    { status: 429, headers: createRateLimitHeaders(result.remaining, result.resetTime, result.retryAfter) }
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (request.method === "POST" && THROTTLED_AUTH_PATHS.has(pathname)) {
    const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
    const perIp = await checkRateLimitAsync(`ip:${ip}`, pathname, RATE_LIMIT_CONFIGS.auth, "auth-ip");
    if (!perIp.allowed) return tooManyRequests(perIp);
    const global = await checkRateLimitAsync("anonymous", pathname, GLOBAL_AUTH_LIMIT, "auth-global");
    if (!global.allowed) return tooManyRequests(global);
  }

  // Only protect API routes — page auth is handled by client-side AuthGuard
  if (!pathname.startsWith("/api/")) return NextResponse.next();

  // Allow explicitly public API routes
  if (isPublicApiRoute(pathname, request.method)) {
    return NextResponse.next();
  }

  // Priority: 1. Authorization: Bearer header (explicit API client), 2. Cookie fallback
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const cookieToken = request.cookies.get(COOKIE_NAME)?.value;
  const token = bearerToken || cookieToken;

  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let session;
  try {
    session = await verifySessionToken(token);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // The cookie is sent automatically, so a write relying on it must come from our own
  // pages. Browsers set Sec-Fetch-Site themselves; scripts and API clients use Bearer.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!bearerToken && MUTATING_METHODS.has(request.method) && fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Permintaan lintas situs ditolak." },
      { status: 403 }
    );
  }

  // Fail-closed tenant isolation: route handlers scope queries with
  // `session.tenantId ? { tenantId } : {}`, which would expose every tenant's data
  // to a tenant-less user. Reject such sessions for all protected API routes.
  if (typeof session.tenantId !== "number") {
    return NextResponse.json(
      {
        error: "TENANT_REQUIRED",
        message: "Akun Anda belum terhubung ke tenant. Hubungi administrator.",
      },
      { status: 403 }
    );
  }

  // Role gate: only ADMIN / ANALYST may mutate. VIEWER (and any unknown role) is
  // read-only, except for POST endpoints that merely execute read-only queries.
  if (MUTATING_METHODS.has(request.method) && !canMutate(session.role) && !isViewerSafeWrite(pathname, request.method)) {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Role Anda hanya dapat melihat data (read-only). Hubungi administrator untuk akses ubah.",
      },
      { status: 403 }
    );
  }

  // Rate limiting check
  const identifier = getClientIdentifier(
    session.userId,
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip")
  );
  
  const rateLimitResult = await checkRateLimitAsync(identifier, pathname);

  if (!rateLimitResult.allowed) {
    return tooManyRequests(rateLimitResult);
  }

  // Add rate limit headers to response
  const response = NextResponse.next();
  response.headers.set('X-RateLimit-Remaining', rateLimitResult.remaining.toString());
  response.headers.set('X-RateLimit-Reset', Math.ceil(rateLimitResult.resetTime / 1000).toString());
  
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
