import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  BUILTIN_PRESETS,
  sanitizeTemplateWidgets,
  type TemplateCategory,
} from "@/lib/dashboard-presets";

const VALID_CATEGORIES = new Set<TemplateCategory>(["IOT", "SALES", "QUALITY", "CUSTOM"]);

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const saved = await prisma.dashboardTemplate.findMany({
      where: {
        OR: [
          { userId: session.userId },
          ...(session.tenantId
            ? [{ tenantId: session.tenantId, isShared: true }]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
    });

    const formattedSaved = saved.map((t) => {
      let widgets: unknown[] = [];
      try {
        const parsed = JSON.parse(t.spec || "{}");
        if (Array.isArray(parsed.widgets)) widgets = parsed.widgets;
      } catch {}
      return {
        id: `saved-${t.id}`,
        dbId: t.id,
        name: t.name,
        description: t.description || "",
        category: t.category,
        isShared: t.isShared,
        isBuiltin: false,
        canDelete: t.userId === session.userId || session.role === "ADMIN",
        ownerUserId: t.userId,
        widgets,
        createdAt: t.createdAt,
      };
    });

    return NextResponse.json({
      presets: BUILTIN_PRESETS,
      templates: formattedSaved,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat template dashboard";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const name = String(body?.name ?? "").trim();
    const description = body?.description ? String(body.description).trim().slice(0, 300) : null;
    const rawCat = String(body?.category ?? "CUSTOM").toUpperCase() as TemplateCategory;
    const category: TemplateCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : "CUSTOM";
    const isShared = Boolean(body?.isShared);
    const rawWidgets = body?.widgets;

    if (!name || name.length > 80) {
      return NextResponse.json(
        { error: "Nama template wajib diisi (maks 80 karakter)." },
        { status: 400 }
      );
    }
    if (!Array.isArray(rawWidgets) || rawWidgets.length === 0) {
      return NextResponse.json(
        { error: "Template harus memiliki minimal 1 widget." },
        { status: 400 }
      );
    }

    // Always strip dataSource/filters so tenant table names are never persisted in templates
    const cleanWidgets = sanitizeTemplateWidgets(rawWidgets);

    const created = await prisma.dashboardTemplate.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name,
        description,
        category,
        isShared,
        spec: JSON.stringify({ widgets: cleanWidgets }),
      },
    });

    return NextResponse.json(
      {
        success: true,
        template: {
          id: `saved-${created.id}`,
          dbId: created.id,
          name: created.name,
          description: created.description || "",
          category: created.category,
          isShared: created.isShared,
          isBuiltin: false,
          canDelete: true,
          widgets: cleanWidgets,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan template dashboard";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const rawId = searchParams.get("id");
    const id = rawId ? Number(rawId) : NaN;
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "ID template tidak valid" }, { status: 400 });
    }

    const existing = await prisma.dashboardTemplate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
    }

    // Enforce same-tenant + owner-or-ADMIN authorization
    if (session.tenantId && existing.tenantId && existing.tenantId !== session.tenantId) {
      return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
    }
    if (existing.userId !== session.userId && session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya pemilik template atau ADMIN yang dapat menghapus" },
        { status: 403 }
      );
    }

    await prisma.dashboardTemplate.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus template";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
