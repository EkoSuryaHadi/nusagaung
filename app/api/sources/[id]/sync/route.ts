import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cronProblem, nextRun } from "@/lib/schedule";
import { SyncInProgressError, syncSource } from "@/lib/source-sync";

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
        ...(session.tenantId
          ? { tenantId: session.tenantId }
          : {}),
      },
      select: { id: true, tenantId: true, userId: true, type: true },
    });

    if (!source) {
      return NextResponse.json({ error: "Sumber data tidak ditemukan" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const result = await syncSource(source.id, {
      passwordOverride: typeof body?.password === "string" ? body.password : undefined,
      limitOverride: typeof body?.limit === "number" ? body.limit : undefined,
      autoPromoteToSilver:
        typeof body?.autoPromoteToSilver === "boolean" ? body.autoPromoteToSilver : undefined,
      promoteMode: body?.promoteMode === "strict" ? "strict" : "clean_and_split",
      tenantId: session.tenantId,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof SyncInProgressError) return NextResponse.json({ error: err.message }, { status: 409 });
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
        userId: session.userId,
        ...(session.tenantId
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

    if (source.type !== "DATABASE" && source.type !== "GOOGLE_SHEETS") {
      return NextResponse.json({ error: "Sumber ini tidak bisa disinkronkan otomatis" }, { status: 400 });
    }
    if (typeof body?.syncCron === "string") {
      const cron = body.syncCron.trim();
      const problem = cron ? cronProblem(cron) : null;
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      cfg.syncCron = cron;
    }
    if (source.type === "DATABASE" && (body?.syncMode === "full" || body?.syncMode === "incremental")) {
      const known: string[] | null = Array.isArray(cfg.sourceColumns) ? cfg.sourceColumns : null;
      const cursorColumn = String(body.cursorColumn ?? "");
      const primaryKey: string[] = Array.isArray(body.primaryKey) ? body.primaryKey.map(String).filter(Boolean) : [];
      if (body.syncMode === "incremental") {
        if (!cursorColumn) {
          return NextResponse.json({ error: "Pilih kolom acuan, misalnya updated_at atau id." }, { status: 400 });
        }
        const unknown = known && [cursorColumn, ...primaryKey].find((c) => !known.includes(c));
        if (unknown) return NextResponse.json({ error: `Kolom "${unknown}" tidak ada di sumber` }, { status: 400 });
      }
      // Another reference column means the saved position no longer applies: read everything once more.
      if (cfg.syncMode !== body.syncMode || cfg.cursorColumn !== cursorColumn) delete cfg.lastCursor;
      cfg.syncMode = body.syncMode;
      cfg.cursorColumn = cursorColumn;
      cfg.primaryKey = primaryKey;
    }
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
      nextRunAt: cfg.syncCron ? nextRun(cfg.syncCron) : null,
      syncMode: cfg.syncMode || "full",
      autoPromoteToSilver: Boolean(cfg.autoPromoteToSilver),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui jadwal sinkronisasi";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
