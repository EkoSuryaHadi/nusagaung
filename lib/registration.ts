/**
 * Self-registration exists only to create the very first account of an install.
 * Afterwards an admin creates accounts from the settings page.
 */
import { prisma } from "@/lib/prisma";

export const REGISTRATION_CLOSED_MESSAGE =
  "Registrasi ditutup. Minta administrator workspace membuatkan akun Anda.";

export async function isRegistrationOpen(): Promise<boolean> {
  return (await prisma.user.count()) === 0;
}
