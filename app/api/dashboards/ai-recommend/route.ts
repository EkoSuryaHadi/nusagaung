import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import {
  recommendWidgetsForSource,
  type SchemaCol,
} from "@/lib/ai-dashboard-generator";
import { buildLiveVisualProfile, formatProfileForPrompt } from "@/lib/ai-data-profile";
import { describeIntent, parsePromptIntent } from "@/lib/ai-prompt-parser";
import { validateAndRepairWidgets } from "@/lib/ai-widget-validator";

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
        { error: "dataSource wajib diisi dengan format layer/table (contoh: silver/iot_sensor)" },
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
        ...(session.tenantId
          ? { OR: [{ tenantId: session.tenantId }, { tenantId: null }] }
          : {}),
      },
    });

    if (!tableMeta) {
      return NextResponse.json(
        { error: "Tabel tidak ditemukan untuk tenant Anda" },
        { status: 404 }
      );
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

    const heuristic = recommendWidgetsForSource(
      normalizedSource,
      displayName,
      columns,
      liveProfile,
      intent
    );

    const deepseekKey = process.env.DEEPSEEK_API_KEY;
    const baseUrl = (process.env.AI_BASE_URL || DEFAULT_AI_BASE_URL).replace(/\/+$/, "");
    const model = process.env.AI_MODEL || DEFAULT_AI_MODEL;

    if (deepseekKey && String(prompt).trim() && columns.length > 0) {
      try {
        const profileSummary = formatProfileForPrompt(columns, liveProfile);
        const sysPrompt = `Kamu adalah arsitek BI spesialis IoT & Analitik. Berikan 4-6 rekomendasi widget untuk tabel "${normalizedSource}".
${profileSummary}
ATURAN PENTING:
- Tipe widget hanya: KPI | LINE | BAR | PIE | AREA | COMBO | GAUGE | TABLE.
- Untuk metrik sensor kontinu (suhu/temp, humidity, pressure, voltage, rpm, ph, co2, battery), WAJIB pakai agregasi "AVG" atau "MAX", JANGAN "SUM".
- Gunakan dateGranularity "minute" atau "hour" untuk IoT.
- Gunakan HANYA nama kolom dari daftar di atas.
Output HANYA JSON valid: {"summary":"...","recommendations":[{"id":"...","category":"trend|threshold|comparison|distribution|kpi|detail","reason":"...","confidence":0.95,"recommendedAgg":"AVG","widget":{"type":"...","title":"...","gridX":0,"gridY":0,"gridW":6,"gridH":4,"config":{"dataSource":"${normalizedSource}"}}}]}.`;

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
          if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
            const rawWidgets = parsed.recommendations.map((r: any) => r?.widget).filter(Boolean);
            const validated = validateAndRepairWidgets(
              rawWidgets,
              columns,
              normalizedSource,
              { timeSpanHours: liveProfile.timeSpanHours, maxWidgets: 6 }
            );
            if (validated.widgets.length > 0) {
              const mapped = validated.widgets.map((w, idx) => {
                const orig = parsed.recommendations[idx] || {};
                return {
                  id: String(orig.id || `rec-llm-${idx}`),
                  category: orig.category || "comparison",
                  reason: String(orig.reason || "Rekomendasi AI berdasarkan profil data."),
                  confidence: typeof orig.confidence === "number" ? orig.confidence : 0.9,
                  recommendedAgg: String(w.config.aggregation || "RAW"),
                  widget: w,
                };
              });
              return NextResponse.json({
                source: "llm",
                domain: liveProfile.domain,
                summary: parsed.summary || heuristic.summary,
                profile: liveProfile,
                understood: describeIntent(intent),
                warnings: validated.warnings,
                repaired: validated.repaired,
                recommendations: mapped,
              });
            }
          }
        }
      } catch {
        // Fall through cleanly to offline IoT-aware heuristic
      }
    }

    return NextResponse.json({
      source: "heuristic",
      domain: heuristic.domain,
      summary: heuristic.summary,
      profile: liveProfile,
      understood: describeIntent(intent),
      warnings: [],
      repaired: 0,
      recommendations: heuristic.recommendations,
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Gagal menghasilkan rekomendasi visual";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
