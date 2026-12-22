import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readScopeWithLegacy } from "@/lib/read-scope";
import { executeSafeWidgetQuery, type WidgetQueryConfig } from "@/lib/dashboard-query";
import { applyRoleMasking } from "@/lib/masking";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsedId = parseInt(id, 10);
  if (isNaN(parsedId)) {
    return NextResponse.json({ error: "Invalid dashboard ID" }, { status: 400 });
  }

  const dashboard = await prisma.dashboard.findFirst({
    where: {
      id: parsedId,
      ...readScopeWithLegacy(session),
    },
    include: { widgets: true },
  });

  if (!dashboard) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Build CSV with all widget data
  const rows: string[] = [];
  rows.push(`Dashboard: ${dashboard.name}`);
  rows.push(`Exported: ${new Date().toISOString()}`);
  rows.push("");

  for (const widget of dashboard.widgets) {
    const cfg: WidgetQueryConfig = JSON.parse(widget.config || "{}");

    rows.push(`--- ${widget.type}: ${widget.title} ---`);

    try {
      const { rows: raw, sql } = await executeSafeWidgetQuery(widget.type, cfg, {
        tenantId: session.tenantId ?? undefined,
        verifyTenantTable: true,
      });
      const { rows: data } = applyRoleMasking(raw, session.role);

      if (!sql) {
        rows.push(`Type: ${widget.type}, Config: ${widget.config}`);
      } else if (data.length > 0) {
        const cols = Object.keys(data[0]);
        rows.push(cols.join(","));
        for (const row of data) {
          rows.push(
            cols
              .map((c) => {
                const v = row[c];
                if (v === null || v === undefined) return "";
                const s = String(v);
                return s.includes(",") || s.includes('"') || s.includes("\n")
                  ? `"${s.replace(/"/g, '""')}"`
                  : s;
              })
              .join(",")
          );
        }
      } else {
        rows.push("(no data)");
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Query error";
      rows.push(`(error: ${message})`);
    }
    rows.push("");
  }

  return new NextResponse(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${dashboard.name.replace(/[^a-zA-Z0-9]/g, "_")}_export.csv"`,
    },
  });
}
