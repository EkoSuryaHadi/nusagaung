/** Shared by the API routes and the sign-up / reset forms. Keep free of server-only imports. */
export const MIN_PASSWORD_LENGTH = 8;

export const PASSWORD_TOO_SHORT_MESSAGE = `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;

export function isPasswordTooShort(password: unknown): boolean {
  return typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH;
}
