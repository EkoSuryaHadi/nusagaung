import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { signSession, getSessionCookieOptions, COOKIE_NAME, type SessionData } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";
import { checkLoginLock, recordLoginFailure, clearLoginFailures } from "@/lib/login-lockout";

const INVALID_CREDENTIALS = "Email atau password salah.";

// Compared against when the email is unknown so response time does not reveal which accounts exist.
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync("gaung-dummy-password", 10));

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.toLowerCase().trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const remember = body?.rememberMe !== false;
    if (!email || !password) {
      return NextResponse.json({ error: "Email dan password wajib diisi." }, { status: 400 });
    }

    const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));

    // Reject locked-out guessers before spending a DB query and a bcrypt round.
    const lock = await checkLoginLock(email, ip);
    if (lock.locked) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${Math.ceil((lock.retryAfter || 60) / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(lock.retryAfter) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { tenant: true },
    });

    // Always run one bcrypt comparison, and return one generic error for both
    // "unknown account" and "wrong password" (no account enumeration).
    const ok = await bcrypt.compare(password, user?.password || getDummyHash());
    if (!user || !ok) {
      await recordLoginFailure(email, ip);
      return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
    }

    await clearLoginFailures(email, ip);
    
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
    
    const token = await signSession(session, remember);
    const response = NextResponse.json({ 
      success: true, 
      session, 
      token, 
      redirectTo: "/dashboard" 
    });
    
    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions(request, remember));
    
    return response;
  } catch (e: any) {
    console.error("[LOGIN API ERROR]", e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}
