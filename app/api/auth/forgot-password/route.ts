import { NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import { hashResetToken } from "@/lib/reset-token";

export async function POST(request: Request) {
  try {
    const { email } = await request.json();
    if (!email) {
      return NextResponse.json(
        { error: "Email wajib diisi." },
        { status: 400 }
      );
    }

    const cleanEmail = email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      // Security best practice: don't reveal whether email exists,
      // but for local developer/self-hosted clarity return a gentle notice
      return NextResponse.json({
        success: true,
        message: "Jika email terdaftar, instruksi reset kata sandi telah dikirim.",
      });
    }

    // Generate secure 32-byte hex token
    const token = crypto.randomBytes(32).toString("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour validity

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetToken: hashResetToken(token),
        resetTokenExpiry: expiry,
      },
    });

    const resetUrl = `/reset-password?token=${token}`;

    // The link goes to the server log only; returning it would let anyone who knows
    // an email address take over the account.
    console.log(`[AUTH] Password reset requested for ${cleanEmail}. Reset URL: ${resetUrl}`);

    return NextResponse.json({
      success: true,
      message: "Jika email terdaftar, instruksi reset kata sandi telah dikirim.",
    });
  } catch (err: any) {
    console.error("[FORGOT PASSWORD ERROR]", err);
    return NextResponse.json(
      { error: "Gagal memproses permintaan reset kata sandi: " + err.message },
      { status: 500 }
    );
  }
}
