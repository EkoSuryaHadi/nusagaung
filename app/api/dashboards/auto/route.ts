import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { buildHeuristicDashboard, type SchemaCol } from "@/lib/ai-dashboard-generator";
import { buildLiveVisualProfile } from "@/lib/ai-data-profile";

/**
 * Creates and saves a ready-made dashboard for one table in a single step.
 * Uses the built-in rules only, so no data leaves the server and it always answers quickly.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const [rawLayer, ...rest] = String(body?.dataSource ?? "").split("/");
    const layer = validateLayer(rawLayer);
    const table = validateIdentifier(rest.join("/"), "Table name");

    const tableMeta = await prisma.lakehouseTable.findFirst({
      where: {
        layer: layer.toUpperCase(),
        tableName: table,
        ...(session.tenantId ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] } : {}),
      },
    });
    if (!tableMeta) {
      return NextResponse.json({ error: "Tabel tidak ditemukan untuk tenant Anda" }, { status: 404 });
    }

    const parsed: unknown = JSON.parse(tableMeta.schema || "[]");
    const columns: SchemaCol[] = (Array.isArray(parsed) ? parsed : [])
      .filter((c) => typeof c?.name === "string")
      .map((c) => ({ name: c.name, type: String(c.type || "TEXT") }));
    if (columns.length === 0) {
      return NextResponse.json({ error: "Tabel ini belum punya kolom yang bisa ditampilkan" }, { status: 400 });
    }

    const label = String(body?.name ?? "").trim().slice(0, 120) || tableMeta.displayName || table;
    // A re-uploaded file may reuse the table name, so a cached profile could describe old data.
    const profile = await buildLiveVisualProfile(layer, table, columns, { skipCache: true });
    const { name, widgets } = buildHeuristicDashboard(`${layer}/${table}`, label, columns, "", profile);
    for (const w of widgets) {
      if (w.type !== "TEXT") continue;
      w.title = "Tentang dashboard ini";
      w.config = {
        ...w.config,
        content: `- Dibuat otomatis dari **${label}**\n- Klik **Ubah** untuk mengganti atau menambah grafik`,
      };
    }

    const dashboard = await prisma.dashboard.create({
      data: {
        userId: session.userId,
        tenantId: session.tenantId ?? null,
        name,
        description: `Dibuat otomatis dari data ${label}`,
        widgets: {
          create: widgets.map((w) => ({
            type: w.type,
            title: w.title,
            // The profile only samples the table; "auto" follows the real time span instead.
            config: JSON.stringify(w.config.dateGranularity ? { ...w.config, dateGranularity: "auto" } : w.config),
            gridX: w.gridX,
            gridY: w.gridY,
            gridW: w.gridW,
            gridH: w.gridH,
          })),
        },
      },
      select: { id: true, name: true },
    });
    return NextResponse.json(dashboard);
  } catch (err: unknown) {
    if (err instanceof TypeError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[DASHBOARD-AUTO]", err);
    return NextResponse.json({ error: "Dashboard otomatis gagal dibuat. Coba lagi sebentar lagi." }, { status: 500 });
  }
}
