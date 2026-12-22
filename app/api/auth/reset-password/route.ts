import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { hashResetToken } from "@/lib/reset-token";
import { isPasswordTooShort, PASSWORD_TOO_SHORT_MESSAGE } from "@/lib/password-policy";

export async function POST(request: Request) {
  try {
    const { token, password } = await request.json();

    if (!token || !password) {
      return NextResponse.json(
        { error: "Token dan kata sandi baru wajib diisi." },
        { status: 400 }
      );
    }

    if (isPasswordTooShort(password)) {
      return NextResponse.json(
        { error: PASSWORD_TOO_SHORT_MESSAGE },
        { status: 400 }
      );
    }

    // Find user with matching unexpired token
    const user = await prisma.user.findFirst({
      where: {
        resetToken: hashResetToken(String(token)),
        resetTokenExpiry: {
          gt: new Date(),
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Token reset tidak valid atau sudah kedaluwarsa. Silakan ajukan permohonan baru." },
        { status: 400 }
      );
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Update user password and invalidate reset token
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    console.log(`[AUTH] Password successfully reset for user ID: ${user.id} (${user.email})`);

    return NextResponse.json({
      success: true,
      message: "Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.",
    });
  } catch (err: any) {
    console.error("[RESET PASSWORD ERROR]", err);
    return NextResponse.json(
      { error: "Gagal memperbarui kata sandi: " + err.message },
      { status: 500 }
    );
  }
}
