import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getSession, verifySessionToken } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isPasswordTooShort, PASSWORD_TOO_SHORT_MESSAGE } from "@/lib/password-policy";

async function getAuthSession(request: NextRequest) {
  let session = await getSession();
  if (!session) {
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      session = await verifySessionToken(authHeader.slice(7));
    }
  }
  return session;
}

export async function GET(request: NextRequest) {
  try {
    const session = await getAuthSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role?.toUpperCase() !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Administrator yang memiliki akses ke manajemen pengguna." },
        { status: 403 }
      );
    }

    const tenantFilter = session.tenantId ? { tenantId: session.tenantId } : {};

    const users = await prisma.user.findMany({
      where: tenantFilter,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, users });
  } catch (err: any) {
    console.error("[USERS API GET ERROR]", err);
    return NextResponse.json(
      { error: "Gagal mengambil daftar pengguna: " + err.message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getAuthSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role?.toUpperCase() !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Administrator yang dapat menambahkan pengguna baru." },
        { status: 403 }
      );
    }

    const { name, email, password, role = "ANALYST" } = await request.json();

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Nama, email, dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }

    if (isPasswordTooShort(password)) {
      return NextResponse.json(
        { error: PASSWORD_TOO_SHORT_MESSAGE },
        { status: 400 }
      );
    }

    const validRoles = ["ADMIN", "ANALYST", "VIEWER"];
    const targetRole = validRoles.includes(role?.toUpperCase()) ? role.toUpperCase() : "ANALYST";

    const cleanEmail = email.toLowerCase().trim();

    // Check if user already exists
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Pengguna dengan email ini sudah terdaftar." },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    let targetTenantId = session.tenantId;
    if (!targetTenantId) {
      const defaultTenant = await prisma.tenant.findFirst();
      targetTenantId = defaultTenant?.id;
    }

    const newUser = await prisma.user.create({
      data: {
        name: name.trim(),
        email: cleanEmail,
        password: hashedPassword,
        role: targetRole,
        tenantId: targetTenantId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    // Optional audit log
    try {
      if (targetTenantId) {
        await prisma.auditLog.create({
          data: {
            tenantId: targetTenantId,
            userId: session.id,
            action: "USER_CREATE",
            resource: `user:${newUser.id}`,
            details: JSON.stringify({ email: newUser.email, role: newUser.role }),
          },
        });
      }
    } catch {
      // Non-critical audit log fail
    }

    return NextResponse.json({
      success: true,
      message: "Pengguna baru berhasil ditambahkan.",
      user: newUser,
    });
  } catch (err: any) {
    console.error("[USERS API POST ERROR]", err);
    return NextResponse.json(
      { error: "Gagal membuat pengguna baru: " + err.message },
      { status: 500 }
    );
  }
}
