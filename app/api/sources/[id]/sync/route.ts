import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { syncRemoteDbSource } from "@/lib/source-sync";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id: rawId } = await params;
    const sourceId = Number(rawId);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return NextResponse.json({ error: "ID sumber data tidak valid" }, { status: 400 });
    }

    const source = await prisma.dataSource.findFirst({
      where: {
        id: sourceId,
        ...(session.tenantId && session.role !== "ADMIN"
          ? { tenantId: session.tenantId }
          : {}),
      },
      select: { id: true, tenantId: true, userId: true, type: true },
    });

    if (!source) {
      return NextResponse.json({ error: "Sumber data tidak ditemukan" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const result = await syncRemoteDbSource(source.id, {
      passwordOverride: typeof body?.password === "string" ? body.password : undefined,
      limitOverride: typeof body?.limit === "number" ? body.limit : undefined,
      autoPromoteToSilver:
        typeof body?.autoPromoteToSilver === "boolean" ? body.autoPromoteToSilver : undefined,
      promoteMode: body?.promoteMode === "strict" ? "strict" : "clean_and_split",
      tenantId: session.tenantId,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyinkronkan sumber database";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id: rawId } = await params;
    const sourceId = Number(rawId);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return NextResponse.json({ error: "ID sumber data tidak valid" }, { status: 400 });
    }

    const source = await prisma.dataSource.findFirst({
      where: {
        id: sourceId,
        ...(session.tenantId && session.role !== "ADMIN"
          ? { tenantId: session.tenantId }
          : {}),
      },
    });
    if (!source) {
      return NextResponse.json({ error: "Sumber data tidak ditemukan" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    let cfg: Record<string, any> = {};
    try {
      cfg = JSON.parse(source.config || "{}");
    } catch {}

    if (typeof body?.syncCron === "string") cfg.syncCron = body.syncCron.trim();
    if (typeof body?.autoPromoteToSilver === "boolean") {
      cfg.autoPromoteToSilver = body.autoPromoteToSilver;
    }

    await prisma.dataSource.update({
      where: { id: source.id },
      data: { config: JSON.stringify(cfg) },
    });

    return NextResponse.json({
      success: true,
      syncCron: cfg.syncCron || "",
      autoPromoteToSilver: Boolean(cfg.autoPromoteToSilver),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui jadwal sinkronisasi";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
