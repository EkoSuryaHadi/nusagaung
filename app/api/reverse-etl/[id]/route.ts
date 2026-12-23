import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const destId = parseInt(id, 10);
  if (isNaN(destId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  try {
    const destination = await prisma.reverseEtlDestination.findFirst({
      where: {
        id: destId,
        ...(session.tenantId ? { tenantId: session.tenantId } : {}),
      },
      include: {
        logs: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    if (!destination) {
      return NextResponse.json({ error: "Destination not found" }, { status: 404 });
    }

    return NextResponse.json(destination);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const destId = parseInt(id, 10);
  if (isNaN(destId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  try {
    const body = await req.json();
    const updateData: any = {};
    if (body.name !== undefined) updateData.name = body.name;
    if (body.type !== undefined) updateData.type = body.type;
    if (body.sourceLayer !== undefined) updateData.sourceLayer = body.sourceLayer.toUpperCase();
    if (body.sourceTable !== undefined) updateData.sourceTable = body.sourceTable;
    if (body.targetUrl !== undefined) updateData.targetUrl = body.targetUrl;
    if (body.headers !== undefined) {
      updateData.headers = typeof body.headers === "object" ? JSON.stringify(body.headers) : body.headers;
    }
    if (body.mapping !== undefined) {
      updateData.mapping = typeof body.mapping === "object" ? JSON.stringify(body.mapping) : body.mapping;
    }
    if (body.schedule !== undefined) updateData.schedule = body.schedule;
    if (body.status !== undefined) updateData.status = body.status;

    const owned = await prisma.reverseEtlDestination.findFirst({
      where: { id: destId, ...(session.tenantId ? { tenantId: session.tenantId } : {}) },
      select: { id: true },
    });
    if (!owned) return NextResponse.json({ error: "Destination not found" }, { status: 404 });

    const updated = await prisma.reverseEtlDestination.update({
      where: { id: destId },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const destId = parseInt(id, 10);
  if (isNaN(destId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  try {
    const owned = await prisma.reverseEtlDestination.findFirst({
      where: { id: destId, ...(session.tenantId ? { tenantId: session.tenantId } : {}) },
      select: { id: true },
    });
    if (!owned) return NextResponse.json({ error: "Destination not found" }, { status: 404 });

    await prisma.reverseEtlDestination.delete({
      where: { id: destId },
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
