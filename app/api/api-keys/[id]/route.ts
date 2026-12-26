import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.role || "").toUpperCase() !== "ADMIN" || !session.tenantId) {
    return NextResponse.json({ error: "Khusus Administrator" }, { status: 403 });
  }
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "ID tidak valid" }, { status: 400 });
  const { count } = await prisma.apiKey.deleteMany({ where: { id, tenantId: session.tenantId } });
  if (count === 0) return NextResponse.json({ error: "Kunci tidak ditemukan" }, { status: 404 });
  logAudit({ userId: session.userId, tenantId: session.tenantId, action: "API_KEY_DELETED", resource: "ApiKey", details: { id } });
  return NextResponse.json({ success: true });
}
