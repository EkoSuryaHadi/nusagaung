import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { signSession, getSessionCookieOptions, COOKIE_NAME, type SessionData } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json({ error: "Email dan password wajib diisi." }, { status: 400 });
    }
    
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { tenant: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }
    
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return NextResponse.json({ error: "Password salah." }, { status: 401 });
    }
    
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
    const response = NextResponse.json({ 
      success: true, 
      session, 
      token, 
      redirectTo: "/dashboard" 
    });
    
    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions(request));
    
    return response;
  } catch (e: any) {
    console.error("[LOGIN API ERROR]", e);
    return NextResponse.json({ error: "Server error: " + (e?.message || "Unknown error") }, { status: 500 });
  }
}
