import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScope } from "@/lib/read-scope";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const dashboard = await prisma.dashboard.findFirst({
    where: { id: parseInt(id), ...readScope(session) },
    include: { widgets: { orderBy: { createdAt: "asc" } } },
  });

  if (!dashboard) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const isOwner = dashboard.userId === session.userId;
  return NextResponse.json({
    ...dashboard,
    shareToken: isOwner ? dashboard.shareToken : null,
    isOwner,
  });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsedId = parseInt(id, 10);
  if (isNaN(parsedId)) {
    return NextResponse.json({ error: "Invalid dashboard ID" }, { status: 400 });
  }

  const existing = await prisma.dashboard.findFirst({
    where: {
      id: parsedId,
      userId: session.userId,
      ...(session.tenantId ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] } : {}),
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const { name, description, layout, isPublic, widgets } = body;

  const dashboard = await prisma.$transaction(async (tx) => {
    if (Array.isArray(widgets)) {
      await tx.dashboardWidget.deleteMany({ where: { dashboardId: parsedId } });
    }

    return tx.dashboard.update({
      where: { id: parsedId },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(layout !== undefined && { layout: typeof layout === "string" ? layout : JSON.stringify(layout) }),
        ...(isPublic !== undefined && { isPublic }),
        ...(Array.isArray(widgets) && {
          widgets: {
            create: widgets.map((w: any) => ({
              type: w.type || "TEXT",
              title: w.title || "Untitled",
              config: typeof w.config === "string" ? w.config : JSON.stringify(w.config || {}),
              gridX: w.gridX || 0,
              gridY: w.gridY || 0,
              gridW: w.gridW || 4,
              gridH: w.gridH || 3,
              refreshInterval:
                typeof w.refreshInterval === "number" &&
                Number.isFinite(w.refreshInterval) &&
                w.refreshInterval > 0
                  ? Math.floor(w.refreshInterval)
                  : null,
            })),
          },
        }),
      },
      include: { widgets: { orderBy: { createdAt: "asc" } } },
    });
  });

  return NextResponse.json(dashboard);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsedId = parseInt(id);
  
  // Try with tenantId first
  const deleted = await prisma.dashboard.deleteMany({
    where: { id: parsedId, userId: session.userId, ...(session.tenantId ? { tenantId: session.tenantId } : {}) },
  });
  
  // Fallback: legacy dashboards with NULL tenantId
  if (deleted.count === 0 && session.tenantId) {
    // Auto-fix tenantId, then delete
    await prisma.dashboard.updateMany({
      where: { id: parsedId, userId: session.userId, tenantId: null },
      data: { tenantId: session.tenantId },
    });
    await prisma.dashboard.deleteMany({
      where: { id: parsedId, userId: session.userId, tenantId: session.tenantId },
    });
  }

  return NextResponse.json({ success: true });
}
