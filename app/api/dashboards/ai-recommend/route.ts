import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import { getAiConfig } from "@/lib/ai-config";
import { AI_ANSWER_UNUSABLE, AI_KEY_MISSING, describeAiException, describeAiHttpError } from "@/lib/ai-status";
import {
  recommendWidgetsForSource,
  type SchemaCol,
} from "@/lib/ai-dashboard-generator";
import { buildLiveVisualProfile, formatProfileForPrompt } from "@/lib/ai-data-profile";
import { describeIntent, parsePromptIntent } from "@/lib/ai-prompt-parser";
import { validateAndRepairWidgets } from "@/lib/ai-widget-validator";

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
    const trimmedPrompt = String(prompt || "").trim();
    const intent = parsePromptIntent(trimmedPrompt, {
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

    const { apiKey: deepseekKey, baseUrl, model } = getAiConfig("dashboard");

    // Why the rule engine answered instead of the AI; shown to the user.
    let aiNotice = deepseekKey ? AI_ANSWER_UNUSABLE : AI_KEY_MISSING;

    // Always invoke LLM when an API key is configured — even when user opens panel without typing a prompt!
    if (deepseekKey && columns.length > 0) {
      try {
        const profileSummary = formatProfileForPrompt(columns, liveProfile);
        const userGoal =
          trimmedPrompt ||
          `Berikan 5-6 rekomendasi visualisasi BI terbaik, beragam (KPI, Tren, Perbandingan Kategori, Proporsi Donut, Tabel), dan paling bermakna untuk tabel "${displayName}".`;

        const sysPrompt = `Kamu adalah Principal BI Architect. Berikan 5-6 rekomendasi widget untuk tabel "${normalizedSource}".

${profileSummary}

ATURAN WAJIB:
1. Tipe widget hanya: KPI | LINE | BAR | PIE | AREA | COMBO | GAUGE | TABLE | HISTOGRAM | BOXPLOT | TREEMAP | PIVOT | SCATTER.
   Widget analitik tambahan (pakai bila datanya cocok):
   - HISTOGRAM: sebaran satu kolom angka. config: xField (angka), bucketEdges (mis. "30,60,90").
   - BOXPLOT: sebaran angka per kategori. config: xField (kategori), yField (angka).
   - TREEMAP: komposisi. config: xField (kategori), columnField (sub-kategori, opsional), aggregation COUNT atau SUM + yField.
   - PIVOT: heatmap dua dimensi. config: xField (baris), columnField (kolom), aggregation, yField (bila bukan COUNT).
   - SCATTER: hubungan dua angka. config: xField, yField.
   - KPI boleh punya compareDateField (kolom tanggal), comparePeriod (month|week|day) dan lowerIsBetter (true untuk umur/aging).
2. JANGAN PERNAH melakukan SUM/AVG pada kolom Tanggal/Waktu, Tahun/Bulan (SalesYear, PurchaseMonth), atau kolom ID/Kode Unik (RecordNo, LicensePlate, No Chasis, _source_id). Untuk menghitung nilai berbeda (mis. jumlah brand atau pelanggan unik) gunakan aggregation COUNT_DISTINCT beserta kolomnya (kpiField pada KPI/GAUGE, yField pada BAR/LINE/AREA/PIE); tidak berlaku untuk tipe lain.
3. JANGAN gunakan kolom ID/Kode Unik sebagai sumbu X pada BAR atau PIE — pilih Kolom Kategori/Dimensi (mis. Brand, Category, Status, Region, Unit Type).
4. Untuk sensor kontinu (suhu/temp, humidity, voltage) ATAU durasi/aging (AgingDays, DaysInInventory), gunakan agregasi "AVG" (bukan SUM). Bila mengukur jumlah unit/transaksi, gunakan aggregation "COUNT" dan yField "COUNT(*)".
5. Gunakan HANYA nama kolom persis seperti di daftar di atas (termasuk spasi bila ada) dan sertakan "dataSource":"${normalizedSource}".
6. Output HANYA JSON valid tanpa markdown:
{"summary":"...","recommendations":[{"id":"...","category":"trend|threshold|comparison|distribution|kpi|detail","reason":"...","confidence":0.95,"recommendedAgg":"AVG|SUM|COUNT|MAX|MIN|COUNT_DISTINCT","widget":{"type":"...","title":"...","gridX":0,"gridY":0,"gridW":6,"gridH":4,"config":{"dataSource":"${normalizedSource}"}}}]}`;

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
              { role: "user", content: userGoal },
            ],
            temperature: 0.2,
            max_tokens: 2500,
          }),
          signal: AbortSignal.timeout(25000),
        });

        if (!llmRes.ok) {
          aiNotice = describeAiHttpError(llmRes.status);
          console.warn("[AI-RECOMMEND] LLM request failed with status", llmRes.status);
        }

        if (llmRes.ok) {
          const data = await llmRes.json();
          const rawText = (data.choices?.[0]?.message?.content || "")
            .replace(/^```(json)?/i, "")
            .replace(/```$/i, "")
            .trim();
          const parsed = JSON.parse(rawText);
          if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
            const keptMeta: any[] = [];
            const rawWidgets: any[] = [];
            for (const r of parsed.recommendations) {
              if (r?.widget) {
                rawWidgets.push(r.widget);
                keptMeta.push(r);
              }
            }
            const validated = validateAndRepairWidgets(
              rawWidgets,
              columns,
              normalizedSource,
              {
                timeSpanHours: liveProfile.timeSpanHours,
                maxWidgets: 6,
                columnStats: liveProfile.columnStats,
              }
            );
            // A specific question can be fully answered by one or two widgets.
            if (validated.widgets.length >= (trimmedPrompt ? 1 : 3)) {
              const seen = new Set<string>();
              const mapped = validated.widgets.map((w, idx) => {
                const orig = keptMeta[validated.sources[idx]] || {};
                return {
                  id: String(orig.id || `rec-llm-${idx}`),
                  category: orig.category || "comparison",
                  reason: String(orig.reason || "Rekomendasi AI berdasarkan profil data."),
                  confidence: typeof orig.confidence === "number" ? orig.confidence : 0.92,
                  recommendedAgg: String(w.config.aggregation || "RAW"),
                  widget: w,
                };
              }).filter(({ widget }) => {
                // The model sometimes proposes the same chart twice.
                const signature = JSON.stringify([widget.type, { ...widget.config, color: undefined }]);
                if (seen.has(signature)) return false;
                seen.add(signature);
                return true;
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
      } catch (llmErr) {
        aiNotice = describeAiException(llmErr);
        console.warn("[AI-RECOMMEND] LLM call fell back to heuristic:", llmErr);
      }
    }

    return NextResponse.json({
      source: "heuristic",
      aiNotice,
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
