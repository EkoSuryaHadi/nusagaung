import { NextResponse } from "next/server";
import crypto from "crypto";
import { isHttpsRequest } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode"); // e.g. 'demo'
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
    const protocol = request.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const configuredAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
    const origin = configuredAppUrl || `${protocol}://${host}`;
    const redirectUri = `${origin}/api/auth/callback/google`;

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const isDemoAllowed =
      process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_OAUTH === "true";

    if (mode === "demo" && !isDemoAllowed) {
      return NextResponse.json(
        { error: "Demo OAuth login is disabled in production." },
        { status: 403 }
      );
    }

    // If demo mode is requested (non-production only), or if Google Client ID is not configured
    if (mode === "demo" || !clientId) {
      if (!clientId && mode !== "demo") {
        // Return redirect with modal setup trigger
        return NextResponse.redirect(new URL("/login?google_modal=setup", request.url));
      }
      // Demo Google login simulation for instant local testing
      const demoState = crypto.randomBytes(16).toString("hex");
      const demoUrl = new URL(`/api/auth/callback/google?code=demo_google_auth_code_${demoState}&state=${demoState}&demo=true`, origin);
      const res = NextResponse.redirect(demoUrl);
      res.cookies.set("google_oauth_state", demoState, {
        httpOnly: true,
        secure: isHttpsRequest(request),
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      });
      return res;
    }

    // Real Google OAuth Flow
    const state = crypto.randomBytes(24).toString("hex");
    const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    googleAuthUrl.searchParams.set("client_id", clientId);
    googleAuthUrl.searchParams.set("redirect_uri", redirectUri);
    googleAuthUrl.searchParams.set("response_type", "code");
    googleAuthUrl.searchParams.set("scope", "openid email profile");
    googleAuthUrl.searchParams.set("access_type", "offline");
    googleAuthUrl.searchParams.set("prompt", "select_account");
    googleAuthUrl.searchParams.set("state", state);

    const response = NextResponse.redirect(googleAuthUrl.toString());
    response.cookies.set("google_oauth_state", state, {
      httpOnly: true,
      secure: isHttpsRequest(request),
      sameSite: "lax",
      path: "/",
      maxAge: 600, // 10 minutes
    });

    return response;
  } catch (err: any) {
    console.error("[GOOGLE AUTH INIT ERROR]", err);
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("Gagal menginisiasi login Google: " + err.message), request.url));
  }
}
