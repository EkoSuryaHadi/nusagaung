import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadTable } from "@/lib/table-access";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const destinations = await prisma.reverseEtlDestination.findMany({
      where: {
        ...(session.tenantId ? { tenantId: session.tenantId } : {}),
      },
      include: {
        logs: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(destinations);
  } catch (error: any) {
    console.error("Failed to fetch reverse ETL destinations:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const {
      name,
      type = "WEBHOOK",
      sourceLayer = "GOLD",
      sourceTable,
      targetUrl,
      headers,
      mapping,
      schedule = "MANUAL",
    } = body;

    if (!name || !sourceTable || !targetUrl) {
      return NextResponse.json(
        { error: "Nama, Sumber Tabel, dan Target URL wajib diisi" },
        { status: 400 }
      );
    }

    if (!(await canReadTable(sourceLayer, sourceTable, session.tenantId))) {
      return NextResponse.json({ error: "Tabel sumber tidak ditemukan" }, { status: 404 });
    }

    const destination = await prisma.reverseEtlDestination.create({
      data: {
        tenantId: session.tenantId || null,
        name,
        type,
        sourceLayer: sourceLayer.toUpperCase(),
        sourceTable,
        targetUrl,
        headers: typeof headers === "object" ? JSON.stringify(headers) : headers || null,
        mapping: typeof mapping === "object" ? JSON.stringify(mapping) : mapping || null,
        schedule,
        status: "ACTIVE",
      },
    });

    return NextResponse.json(destination, { status: 201 });
  } catch (error: any) {
    console.error("Failed to create reverse ETL destination:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
