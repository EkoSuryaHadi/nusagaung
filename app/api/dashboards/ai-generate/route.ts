import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { buildHeuristicDashboard, type SchemaCol } from "@/lib/ai-dashboard-generator";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { dataSource, prompt = "" } = body ?? {};

    if (!dataSource || typeof dataSource !== "string" || !dataSource.includes("/")) {
      return NextResponse.json(
        { error: "dataSource wajib diisi dengan format layer/table (contoh: gold/sales)" },
        { status: 400 }
      );
    }

    const [rawLayer, ...rest] = dataSource.split("/");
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

    let columns: SchemaCol[] = [];
    try {
      const parsed = JSON.parse(tableMeta.schema || "[]");
      if (Array.isArray(parsed)) {
        columns = parsed
          .filter((c: any) => typeof c?.name === "string")
          .map((c: any) => ({ name: c.name, type: String(c.type || "TEXT") }));
      }
    } catch {}

    const normalizedSource = `${layer}/${table}`;
    const displayName = tableMeta.displayName || table;

    const deepseekKey = process.env.DEEPSEEK_API_KEY;
    if (deepseekKey && prompt.trim() && columns.length > 0) {
      try {
        const colSummary = columns.map((c) => `${c.name} (${c.type})`).join(", ");
        const sysPrompt = `Kamu adalah arsitek BI. Buat JSON dashboard 12-kolom untuk tabel "${normalizedSource}" dengan kolom: [${colSummary}].
Output HANYA JSON valid: {"name":"...","widgets":[{"type":"KPI|BAR|LINE|AREA|PIE|COMBO|TABLE|TEXT","title":"...","gridX":0,"gridY":0,"gridW":4,"gridH":3,"config":{...}}]}.
Gunakan hanya kolom yang ada di daftar kolom di atas, dan sertakan "dataSource":"${normalizedSource}" pada setiap widget data.`;

        const llmRes = await fetch("https://ai.sumopod.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deepseekKey}`,
          },
          body: JSON.stringify({
            model: "deepseek-v4-pro",
            messages: [
              { role: "system", content: sysPrompt },
              { role: "user", content: prompt.trim() },
            ],
            temperature: 0.2,
          }),
          signal: AbortSignal.timeout(12000),
        });

        if (llmRes.ok) {
          const data = await llmRes.json();
          const rawText = (data.choices?.[0]?.message?.content || "")
            .replace(/^```(json)?/i, "")
            .replace(/```$/i, "")
            .trim();
          const parsed = JSON.parse(rawText);
          if (parsed && Array.isArray(parsed.widgets) && parsed.widgets.length > 0) {
            return NextResponse.json({
              source: "llm",
              name: parsed.name || `Dashboard ${displayName}`,
              widgets: parsed.widgets.slice(0, 8),
            });
          }
        }
      } catch {
        // Fall through cleanly to offline heuristic generator
      }
    }

    const heuristic = buildHeuristicDashboard(normalizedSource, displayName, columns, prompt);
    return NextResponse.json({
      source: "heuristic",
      ...heuristic,
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal menghasilkan dashboard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
