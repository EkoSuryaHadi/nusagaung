import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import {
  AI_ANSWER_UNUSABLE,
  callChatCompletion,
  describeAiException,
  stripMarkdownCodeFence,
} from "@/lib/ai/gateway";
import {
  buildHeuristicDashboard,
  buildLiveVisualProfile,
  describeIntent,
  formatProfileForPrompt,
  MIN_VALID_AI_WIDGETS,
  parsePromptIntent,
  validateAndRepairWidgets,
  type SchemaCol,
} from "@/lib/ai/viz";
import { packDashboardRows } from "@/lib/dashboard-layout";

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
    const trimmedPrompt = String(prompt || "").trim();
    const intent = parsePromptIntent(trimmedPrompt, {
      columns,
      sampleValues: liveProfile.sampleValues,
    });

    // Why the rule engine answered instead of the AI; shown to the user.
    let aiNotice = AI_ANSWER_UNUSABLE;

    // Always invoke LLM when configured — even if the user left the optional prompt blank!
    if (columns.length > 0) {
      try {
        const profileSummary = formatProfileForPrompt(columns, liveProfile);
        const intentNote = !intent.isEmpty ? `\nIntent terdeteksi: ${describeIntent(intent)}` : "";
        const userGoal =
          trimmedPrompt ||
          `Susun dashboard eksekutif dan operasional terbaik (6-7 widget beragam) untuk tabel "${displayName}" berdasarkan profil kolom di atas.`;

        const sysPrompt = `Kamu adalah Principal BI Architect. Susun JSON dashboard 12-kolom untuk tabel "${normalizedSource}".

${profileSummary}${intentNote}

ATURAN WAJIB:
1. Tipe widget hanya: KPI | BAR | LINE | AREA | PIE | COMBO | GAUGE | TABLE | TEXT | HISTOGRAM | BOXPLOT | TREEMAP | PIVOT | SCATTER.
   Widget analitik tambahan (pakai bila datanya cocok):
   - HISTOGRAM: sebaran satu kolom angka. config: xField (angka), bucketEdges (mis. "30,60,90").
   - BOXPLOT: sebaran angka per kategori. config: xField (kategori), yField (angka).
   - TREEMAP: komposisi. config: xField (kategori), columnField (sub-kategori, opsional), aggregation COUNT atau SUM + yField.
   - PIVOT: heatmap dua dimensi. config: xField (baris), columnField (kolom), aggregation, yField (bila bukan COUNT).
   - SCATTER: hubungan dua angka. config: xField, yField.
   - KPI boleh punya compareDateField (kolom tanggal), comparePeriod (month|week|day) dan lowerIsBetter (true untuk umur/aging).
2. Agregasi hanya: SUM | AVG | COUNT | MIN | MAX | COUNT_DISTINCT. Untuk menghitung nilai berbeda (mis. jumlah brand atau pelanggan unik) gunakan aggregation COUNT_DISTINCT beserta kolomnya (kpiField pada KPI/GAUGE, yField pada BAR/LINE/AREA/PIE); tidak berlaku untuk tipe lain.
3. JANGAN PERNAH melakukan SUM/AVG pada kolom Tanggal/Waktu, Tahun/Bulan (mis. SalesYear, PurchaseMonth), atau kolom ID/Kode Unik (mis. RecordNo, LicensePlate, No Chasis, _source_id).
4. JANGAN gunakan kolom ID/Kode Unik sebagai sumbu X pada BAR atau PIE — pilih Kolom Kategori/Dimensi dengan jumlah unik rendah-menengah (mis. Brand, Category, Status, Region, Unit Type).
5. Untuk metrik sensor kontinu (temp/suhu, humidity, voltage) ATAU metrik durasi/umur/aging (AgingDays, DaysInInventory), gunakan agregasi "AVG" (bukan SUM). Jika tidak ada metrik aditif, gunakan aggregation "COUNT" dan yField "COUNT(*)".
6. Gunakan HANYA nama kolom persis seperti di daftar (termasuk spasi bila ada) dan sertakan "dataSource":"${normalizedSource}" pada setiap widget data.
7. Tata letak 12-kolom rapi tanpa celah:
   - Baris atas (gridY=0, gridH=2): 3 atau 4 kartu KPI/TEXT yang total gridW = 12.
   - Baris tengah (gridY=2, gridH=4): 2 chart berdampingan (mis. LINE/AREA/COMBO gridW=7 + PIE/GAUGE gridW=5).
   - Baris bawah (gridY=6, gridH=4): BAR horizontal (gridW=6) + TABLE/BAR kedua (gridW=6), atau TABLE penuh (gridW=12).
8. Output HANYA JSON valid tanpa markdown:
{"name":"...","widgets":[{"type":"...","title":"...","gridX":0,"gridY":0,"gridW":4,"gridH":2,"config":{...}}]}`;

        const llmRes = await callChatCompletion({
          feature: "dashboard",
          tenantId: session.tenantId,
          messages: [
            { role: "system", content: sysPrompt },
            { role: "user", content: userGoal },
          ],
          temperature: 0.2,
          maxTokens: 2500,
          timeoutMs: 25000,
        });

        if (!llmRes.ok) {
          aiNotice = llmRes.notice || AI_ANSWER_UNUSABLE;
          if (llmRes.status) {
            console.warn("[AI-GENERATE] LLM request failed with status", llmRes.status);
          }
        } else {
          const rawText = stripMarkdownCodeFence(llmRes.content || "");
          const parsed = JSON.parse(rawText);
          if (parsed && Array.isArray(parsed.widgets) && parsed.widgets.length > 0) {
            const validated = validateAndRepairWidgets(
              parsed.widgets,
              columns,
              normalizedSource,
              {
                timeSpanHours: liveProfile.timeSpanHours,
                columnStats: liveProfile.columnStats,
              }
            );
            if (validated.widgets.length >= MIN_VALID_AI_WIDGETS) {
              return NextResponse.json({
                source: "llm",
                domain: liveProfile.domain,
                name: parsed.name || `Dashboard ${displayName}`,
                widgets: packDashboardRows(validated.widgets),
                warnings: validated.warnings,
                dropped: validated.dropped,
                repaired: validated.repaired,
                understood: describeIntent(intent),
              });
            }
            const fallback = buildHeuristicDashboard(
              normalizedSource,
              displayName,
              columns,
              trimmedPrompt,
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
      } catch (llmErr) {
        aiNotice = describeAiException(llmErr);
        console.warn("[AI-GENERATE] LLM call fell back to heuristic:", llmErr);
      }
    }

    const heuristic = buildHeuristicDashboard(
      normalizedSource,
      displayName,
      columns,
      trimmedPrompt,
      liveProfile,
      intent
    );
    return NextResponse.json({
      source: "heuristic",
      aiNotice,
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
