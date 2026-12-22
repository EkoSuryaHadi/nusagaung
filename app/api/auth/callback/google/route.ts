import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import { isRegistrationOpen, REGISTRATION_CLOSED_MESSAGE } from "@/lib/registration";
import { signSession, getSessionCookieOptions, COOKIE_NAME, type SessionData } from "@/lib/auth";

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const isDemo = searchParams.get("demo") === "true";
    const errorParam = searchParams.get("error");

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
    const protocol = request.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const configuredAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
    const origin = configuredAppUrl || `${protocol}://${host}`;
    const redirectUri = `${origin}/api/auth/callback/google`;

    if (errorParam) {
      return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Login Google dibatalkan atau ditolak.")}`, origin));
    }

    // Block demo bypass in production unless explicitly opted in
    const isDemoAllowed =
      process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_OAUTH === "true";
    if (isDemo && !isDemoAllowed) {
      return NextResponse.json(
        { error: "Demo OAuth login is disabled in production." },
        { status: 403 }
      );
    }

    if (!code) {
      return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Kode otorisasi Google tidak ditemukan.")}`, origin));
    }

    // Mandatory CSRF state validation against google_oauth_state cookie
    const cookieState = parseCookieValue(request.headers.get("cookie"), "google_oauth_state");
    if (!state || !cookieState || !timingSafeStringEqual(state, cookieState)) {
      const failRes = NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Validasi keamanan OAuth (state CSRF) gagal. Silakan coba login kembali.")}`, origin)
      );
      failRes.cookies.delete("google_oauth_state");
      return failRes;
    }

    let userEmail = "";
    let userName = "";

    if (isDemo) {
      userEmail = "google.demo@gaungnusa.id";
      userName = "Pengguna Google Demo";
    } else {
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Kredensial GOOGLE_CLIENT_ID belum lengkap di .env.")}`, origin));
      }

      // Exchange code for Google access token
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        console.error("[GOOGLE TOKEN EXCHANGE FAILED]", errText);
        return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Gagal menukar token otorisasi Google.")}`, origin));
      }

      const tokenData = await tokenRes.json();
      const accessToken = tokenData.access_token;

      // Fetch user profile from Google UserInfo endpoint
      const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!profileRes.ok) {
        return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Gagal mengambil data profil Google.")}`, origin));
      }

      const profile = await profileRes.json();
      userEmail = profile.email?.toLowerCase().trim();
      userName = profile.name || profile.given_name || userEmail.split("@")[0];

      if (!userEmail) {
        return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Email Google tidak ditemukan atau tidak diverifikasi.")}`, origin));
      }
    }

    // Lookup existing user or auto-provision
    let user = await prisma.user.findUnique({
      where: { email: userEmail },
      include: { tenant: true },
    });

    if (!user) {
      if (!(await isRegistrationOpen())) {
        return NextResponse.redirect(
          new URL(`/login?error=${encodeURIComponent(REGISTRATION_CLOSED_MESSAGE)}`, origin)
        );
      }

      // Find default tenant or create one
      let defaultTenant = await prisma.tenant.findFirst({
        where: { slug: "default-tenant" },
      });

      if (!defaultTenant) {
        defaultTenant = await prisma.tenant.findFirst();
      }

      if (!defaultTenant) {
        defaultTenant = await prisma.tenant.create({
          data: {
            name: "GaungNusa",
            slug: "default-tenant",
          },
        });
      }

      // Generate random strong password hash for OAuth user
      const randomPassword = crypto.randomBytes(32).toString("hex");
      const hashedPassword = await bcrypt.hash(randomPassword, 10);

      user = await prisma.user.create({
        data: {
          email: userEmail,
          name: userName,
          role: "ADMIN",
          password: hashedPassword,
          tenantId: defaultTenant.id,
        },
        include: { tenant: true },
      });
    }

    // Build session
    const session: SessionData = {
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role as any,
      tenantId: user.tenant?.id,
      tenantName: user.tenant?.name || "GaungNusa",
      tenantSlug: user.tenant?.slug === "default-tenant" ? "nusa2" : (user.tenant?.slug || "nusa2"),
    };

    const token = await signSession(session);

    // Render an automated transition page that synchronizes localStorage and cookies seamlessly
    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Menghubungkan Akun Google — GaungNusa</title>
  <style>
    body {
      margin: 0;
      background: #FAF8F5;
      color: #1C1B18;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
    }
    .card {
      text-align: center;
      padding: 32px;
      background: #FFFFFF;
      border: 1px solid #EAE5DA;
      border-radius: 16px;
      box-shadow: 0 12px 32px rgba(28, 27, 24, 0.08);
      max-width: 360px;
    }
    .spinner {
      width: 40px;
      height: 40px;
      margin: 0 auto 20px;
      border: 3px solid #E6F2EE;
      border-top-color: #0D5C46;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    h2 { font-size: 18px; font-weight: 500; margin: 0 0 8px; color: #0D5C46; }
    p { font-size: 13px; color: #57534A; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="spinner"></div>
    <h2>Autentikasi Google Berhasil</h2>
    <p>Menyiapkan sesi kerja GaungNusa Anda...</p>
  </div>
  <script>
    try {
      const token = ${JSON.stringify(token)};
      const session = ${JSON.stringify(session)};
      localStorage.setItem("gaung_auth", JSON.stringify({ token: token, session: session, ts: Date.now() }));
    } catch (e) {
      console.error("Storage error:", e);
    }
    window.location.href = "/dashboard";
  </script>
</body>
</html>`;

    const response = new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
      },
    });

    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions(request));
    response.cookies.delete("google_oauth_state");

    return response;
  } catch (err: any) {
    console.error("[GOOGLE CALLBACK ERROR]", err);
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("Terjadi kesalahan saat memproses login Google: " + err.message)}`, request.url));
  }
}
