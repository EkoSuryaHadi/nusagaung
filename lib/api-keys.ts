import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/** Read-only keys for /api/v1. A key belongs to one tenant and is stored only as a hash. */

const PREFIX = "gnk_";
const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

export async function createApiKey(tenantId: number, userId: number, name: string) {
  const key = PREFIX + crypto.randomBytes(32).toString("base64url");
  const { id } = await prisma.apiKey.create({
    data: { tenantId, name, createdById: userId, prefix: key.slice(0, 10), keyHash: hash(key) },
  });
  return { id, name, key };
}

/** The key's owner, or null when the header does not hold a valid key. */
export async function verifyApiKey(headers: Headers): Promise<{ id: number; tenantId: number } | null> {
  const key = headers.get("x-api-key") || headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!key.startsWith(PREFIX)) return null;
  const found = await prisma.apiKey.findUnique({
    where: { keyHash: hash(key) },
    select: { id: true, tenantId: true, lastUsedAt: true },
  });
  if (!found) return null;
  if (!found.lastUsedAt || Date.now() - found.lastUsedAt.getTime() > 60_000) {
    await prisma.apiKey.updateMany({ where: { id: found.id }, data: { lastUsedAt: new Date() } });
  }
  return { id: found.id, tenantId: found.tenantId };
}
