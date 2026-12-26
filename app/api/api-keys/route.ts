import { NextRequest, NextResponse } from "next/server";
import { createApiKey } from "@/lib/api-keys";
import { logAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const isAdmin = (role?: string) => (role || "").toUpperCase() === "ADMIN";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdmin(session.role) || !session.tenantId) return NextResponse.json({ error: "Khusus Administrator" }, { status: 403 });
  const keys = await prisma.apiKey.findMany({
    where: { tenantId: session.tenantId },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true },
    orderBy: { id: "desc" },
  });
  return NextResponse.json({ keys });
}

/** The full key is in this response only; afterwards just its first characters are known. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdmin(session.role) || !session.tenantId) return NextResponse.json({ error: "Khusus Administrator" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim().slice(0, 80);
  if (!name) return NextResponse.json({ error: "Nama kunci wajib diisi" }, { status: 400 });
  const key = await createApiKey(session.tenantId, session.userId, name);
  logAudit({ userId: session.userId, tenantId: session.tenantId, action: "API_KEY_CREATED", resource: "ApiKey", details: { id: key.id, name } });
  return NextResponse.json(key, { status: 201, headers: { "Cache-Control": "no-store" } });
}
