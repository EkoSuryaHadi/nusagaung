import crypto from "crypto";

/** Only this digest is stored, so a database leak does not hand out usable reset links. */
export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
