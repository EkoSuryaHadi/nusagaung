import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateIdentifier, validateLayer } from "@/lib/queryGuard";
import {
  recommendWidgetsForSource,
  type SchemaCol,
  type VisualDataProfile,
} from "@/lib/ai-dashboard-generator";
import { detectTableDomain } from "@/lib/data-quality";

async function buildLiveVisualProfile(
  layer: string,
  table: string,
  columns: SchemaCol[]
): Promise<VisualDataProfile> {
  const detected = detectTableDomain(columns);
  const profile: VisualDataProfile = {
    domain: detected.domain,
    columnStats: {},
  };

  try {
    const countRows = (await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "${layer}"."${table}"`
    )) as Array<{ cnt: number }>;
    profile.totalRows = Number(countRows[0]?.cnt ?? 0);

    // Measure time span in hours if a timestamp column exists
    if (detected.timestampCol) {
      try {
        const tsCol = validateIdentifier(detected.timestampCol, "Timestamp column");
        const tsRows = (await prisma.$queryRawUnsafe(
          `SELECT EXTRACT(EPOCH FROM (MAX("${tsCol}"::timestamp) - MIN("${tsCol}"::timestamp))) / 3600.0 AS span_hours
           FROM "${layer}"."${table}"
           WHERE "${tsCol}" IS NOT NULL`
        )) as Array<{ span_hours: number | null }>;
        const span = Number(tsRows[0]?.span_hours);
        if (Number.isFinite(span) && span > 0) {
          profile.timeSpanHours = span;
        }
      } catch {
        // Ignore if column cannot be cast to timestamp
      }
    }

    // Distinct count for device/category column
    if (detected.deviceCol) {
      try {
        const devCol = validateIdentifier(detected.deviceCol, "Device column");
        const devRows = (await prisma.$queryRawUnsafe(
          `SELECT COUNT(DISTINCT "${devCol}")::int AS cnt FROM "${layer}"."${table}"`
        )) as Array<{ cnt: number }>;
        profile.columnStats![devCol] = { distinctCount: Number(devRows[0]?.cnt ?? 0) };
      } catch {}
    }

    // Min/Max/Avg for primary sensor column
    const primarySensor = detected.sensorCols[0];
    if (primarySensor) {
      try {
        const sCol = validateIdentifier(primarySensor, "Sensor column");
        const statRows = (await prisma.$queryRawUnsafe(
          `SELECT MIN("${sCol}"::double precision) AS mn, MAX("${sCol}"::double precision) AS mx, AVG("${sCol}"::double precision) AS av
           FROM "${layer}"."${table}"
           WHERE "${sCol}" IS NOT NULL`
        )) as Array<{ mn: number | null; mx: number | null; av: number | null }>;
        if (statRows[0]) {
          profile.columnStats![sCol] = {
            min: statRows[0].mn !== null ? Number(statRows[0].mn) : undefined,
            max: statRows[0].mx !== null ? Number(statRows[0].mx) : undefined,
            avg: statRows[0].av !== null ? Number(statRows[0].av) : undefined,
          };
        }
      } catch {}
    }
  } catch (err) {
    console.warn("[AI-RECOMMEND] Profile sampling fallback:", err);
  }

  return profile;
}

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

    const heuristic = recommendWidgetsForSource(
      normalizedSource,
      displayName,
      columns,
      liveProfile
    );

    // Optional LLM refinement when DEEPSEEK_API_KEY and user prompt are provided
    const deepseekKey = process.env.DEEPSEEK_API_KEY;
    if (deepseekKey && prompt.trim() && columns.length > 0) {
      try {
        const colSummary = columns.map((c) => `${c.name} (${c.type})`).join(", ");
        const sysPrompt = `Kamu adalah arsitek BI spesialis IoT & Analitik. Berikan 4-6 rekomendasi widget untuk tabel "${normalizedSource}" (domain: ${liveProfile.domain}, kolom: [${colSummary}]).
ATURAN PENTING: Untuk metrik sensor kontinu (suhu/temp, humidity, pressure, voltage, rpm, ph, co2, battery), WAJIB pakai agregasi "AVG" atau "MAX", JANGAN "SUM". Gunakan dateGranularity "minute" atau "hour" untuk IoT.
Output HANYA JSON valid: {"summary":"...","recommendations":[{"id":"...","category":"trend|threshold|comparison|distribution|kpi|detail","reason":"...","confidence":0.95,"recommendedAgg":"AVG","widget":{"type":"KPI|LINE|BAR|PIE|AREA|COMBO|GAUGE|TABLE","title":"...","gridX":0,"gridY":0,"gridW":6,"gridH":4,"config":{"dataSource":"${normalizedSource}",...}}}]}.`;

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
          if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
            return NextResponse.json({
              source: "llm",
              domain: liveProfile.domain,
              summary: parsed.summary || heuristic.summary,
              profile: liveProfile,
              recommendations: parsed.recommendations.slice(0, 6),
            });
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
