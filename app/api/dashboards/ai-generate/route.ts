import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { buildHeuristicDashboard, type SchemaCol } from "@/lib/ai-dashboard-generator";
import { buildLiveVisualProfile, formatProfileForPrompt } from "@/lib/ai-data-profile";
import { describeIntent, parsePromptIntent } from "@/lib/ai-prompt-parser";
import {
  MIN_VALID_AI_WIDGETS,
  validateAndRepairWidgets,
} from "@/lib/ai-widget-validator";

const DEFAULT_AI_BASE_URL = "https://ai.sumopod.com/v1";
const DEFAULT_AI_MODEL = "deepseek-v4-pro";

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
    const liveProfile = await buildLiveVisualProfile(layer, table, columns);
    const intent = parsePromptIntent(String(prompt || ""), {
      columns,
      sampleValues: liveProfile.sampleValues,
    });

    const deepseekKey = process.env.DEEPSEEK_API_KEY;
    const baseUrl = (process.env.AI_BASE_URL || DEFAULT_AI_BASE_URL).replace(/\/+$/, "");
    const model = process.env.AI_MODEL || DEFAULT_AI_MODEL;

    if (deepseekKey && String(prompt).trim() && columns.length > 0) {
      try {
        const profileSummary = formatProfileForPrompt(columns, liveProfile);
        const intentNote = !intent.isEmpty ? `\nIntent terdeteksi: ${describeIntent(intent)}` : "";
        const sysPrompt = `Kamu adalah arsitek BI. Buat JSON dashboard 12-kolom untuk tabel "${normalizedSource}".
${profileSummary}${intentNote}

ATURAN WAJIB:
- Tipe widget hanya: KPI | BAR | LINE | AREA | PIE | COMBO | GAUGE | TABLE | TEXT.
- Agregasi hanya: SUM | AVG | COUNT | MIN | MAX.
- Untuk metrik sensor kontinu (temp/suhu, humidity, pressure, voltage, rpm, ph, co2, battery), gunakan AVG atau MAX, JANGAN SUM.
- Gunakan HANYA nama kolom yang ada di daftar kolom di atas.
- Sertakan "dataSource":"${normalizedSource}" pada setiap widget data.
- Output HANYA JSON valid: {"name":"...","widgets":[{"type":"...","title":"...","gridX":0,"gridY":0,"gridW":4,"gridH":3,"config":{...}}]}.`;

        const llmRes = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deepseekKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: sysPrompt },
              { role: "user", content: String(prompt).trim() },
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
            const validated = validateAndRepairWidgets(
              parsed.widgets,
              columns,
              normalizedSource,
              { timeSpanHours: liveProfile.timeSpanHours }
            );
            if (validated.widgets.length >= MIN_VALID_AI_WIDGETS) {
              return NextResponse.json({
                source: "llm",
                domain: liveProfile.domain,
                name: parsed.name || `Dashboard ${displayName}`,
                widgets: validated.widgets,
                warnings: validated.warnings,
                dropped: validated.dropped,
                repaired: validated.repaired,
                understood: describeIntent(intent),
              });
            }
            // Too few valid widgets after repair — fall through to heuristic
            const fallback = buildHeuristicDashboard(
              normalizedSource,
              displayName,
              columns,
              String(prompt || ""),
              liveProfile,
              intent
            );
            return NextResponse.json({
              source: "heuristic_fallback",
              domain: liveProfile.domain,
              name: fallback.name,
              widgets: fallback.widgets,
              warnings: [
                `Output LLM hanya menyisakan ${validated.widgets.length} widget valid, dialihkan ke generator offline.`,
                ...validated.warnings,
              ],
              dropped: validated.dropped,
              repaired: validated.repaired,
              understood: describeIntent(intent),
            });
          }
        }
      } catch {
        // Fall through cleanly to offline heuristic generator
      }
    }

    const heuristic = buildHeuristicDashboard(
      normalizedSource,
      displayName,
      columns,
      String(prompt || ""),
      liveProfile,
      intent
    );
    return NextResponse.json({
      source: "heuristic",
      domain: liveProfile.domain,
      name: heuristic.name,
      widgets: heuristic.widgets,
      warnings: [],
      dropped: [],
      repaired: 0,
      understood: describeIntent(intent),
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal menghasilkan dashboard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
