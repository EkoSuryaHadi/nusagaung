import { NextRequest, NextResponse } from "next/server";
import { verifyApiKey } from "@/lib/api-keys";
import { checkRateLimitAsync, createRateLimitHeaders } from "@/lib/rate-limit";

const LIMIT = { windowMs: 60_000, maxRequests: parseInt(process.env.DATA_API_RATE_LIMIT || "120", 10) };

/** /api/v1 is open in the middleware, so every route there must start with this check. */
export async function authorizeDataApi(req: NextRequest): Promise<{ keyId: number; tenantId: number } | NextResponse> {
  const key = await verifyApiKey(req.headers);
  if (!key) {
    return NextResponse.json({ error: "Kirim kunci API yang berlaku di header X-Api-Key." }, { status: 401 });
  }
  const rate = await checkRateLimitAsync(`api-key:${key.id}`, "/api/v1", LIMIT);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too Many Requests", retryAfter: rate.retryAfter },
      { status: 429, headers: createRateLimitHeaders(rate.remaining, rate.resetTime, rate.retryAfter) }
    );
  }
  return { keyId: key.id, tenantId: key.tenantId };
}
