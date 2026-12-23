import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { isRegistrationOpen, REGISTRATION_CLOSED_MESSAGE } from "@/lib/registration";
import { signSession, getSessionCookieOptions, COOKIE_NAME, type SessionData } from "@/lib/auth";
import { isPasswordTooShort, PASSWORD_TOO_SHORT_MESSAGE } from "@/lib/password-policy";

export async function GET() {
  return NextResponse.json({ open: await isRegistrationOpen() });
}

export async function POST(request: Request) {
  try {
    if (!(await isRegistrationOpen())) {
      return NextResponse.json({ error: REGISTRATION_CLOSED_MESSAGE }, { status: 403 });
    }

    const { name, email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json({ error: "Email dan password wajib diisi." }, { status: 400 });
    }

    if (isPasswordTooShort(password)) {
      return NextResponse.json({ error: PASSWORD_TOO_SHORT_MESSAGE }, { status: 400 });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existingUser) {
      return NextResponse.json({ error: "Email sudah terdaftar. Silakan masuk di halaman login." }, { status: 400 });
    }

    let tenant = await prisma.tenant.findFirst();
    if (!tenant) {
      tenant = await prisma.tenant.create({
        data: {
          name: "GaungNusa",
          slug: "gaungnusa",
        },
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Create new user record
    const user = await prisma.user.create({
      data: {
        name: name?.trim() || cleanEmail.split("@")[0],
        email: cleanEmail,
        password: hashedPassword,
        role: "ADMIN",
        tenantId: tenant.id,
      },
      include: { tenant: true },
    });

    const session: SessionData = {
      id: user.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role as any,
      tenantId: user.tenant?.id,
      tenantName: user.tenant?.name || "GaungNusa",
      tenantSlug: user.tenant?.slug || "nusa2",
    };

    const token = await signSession(session);
    const response = NextResponse.json({
      success: true,
      session,
      token,
      redirectTo: "/dashboard",
    });

    response.cookies.set(COOKIE_NAME, token, getSessionCookieOptions(request));

    return response;
  } catch (e: any) {
    console.error("[REGISTER API ERROR]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server saat mendaftar: " + e.message }, { status: 500 });
  }
}
