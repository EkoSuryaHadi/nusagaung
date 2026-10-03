import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken, COOKIE_NAME } from "@/lib/auth";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders } from "@/lib/rate-limit";

// Only protect API routes — page auth is handled by client-side AuthGuard
const PROTECTED_API_PREFIXES = ["/api/sources", "/api/pipelines", "/api/dashboards", "/api/dashboard", "/api/lakehouse", "/api/tenants", "/api/lineage", "/api/users"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only run for protected API routes
  const isProtectedApi = PROTECTED_API_PREFIXES.some(p => pathname.startsWith(p));
  if (!isProtectedApi) return NextResponse.next();

  // Allow POST to /api/tenants (tenant registration) and /api/sources/stream-ingest without auth
  if ((pathname === "/api/tenants" || pathname === "/api/sources/stream-ingest") && request.method === "POST") {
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

  // Rate limiting check
  const identifier = getClientIdentifier(
    session.userId,
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip")
  );
  
  const rateLimitResult = checkRateLimit(identifier, pathname);
  
  if (!rateLimitResult.allowed) {
    const headers = createRateLimitHeaders(
      rateLimitResult.remaining,
      rateLimitResult.resetTime,
      rateLimitResult.retryAfter
    );
    return NextResponse.json(
      { 
        error: "Too Many Requests", 
        message: `Rate limit exceeded. Try again in ${rateLimitResult.retryAfter} seconds.`,
        retryAfter: rateLimitResult.retryAfter 
      }, 
      { status: 429, headers }
    );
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
