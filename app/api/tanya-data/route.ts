import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { prepareLakehouseSql } from "@/lib/lakehouse-query";
import { runReadOnlyQuery } from "@/lib/readonly-query";
import { getAiConfig, type AiConfig } from "@/lib/ai-config";

interface ColumnInfo {
  name: string;
  type: string;
}

interface TableCatalog {
  id: number;
  layer: string;
  tableName: string;
  displayName: string | null;
  rowsCount: number;
  columns: ColumnInfo[];
}

// ── GET: Catalog of tables & suggested prompts ─────────────────────────────────
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const rawTables = await prisma.lakehouseTable.findMany({
      where: {
        ...(session.tenantId ? { tenantId: session.tenantId } : {}),
      },
      orderBy: [{ layer: "asc" }, { tableName: "asc" }],
    });

    const tables: TableCatalog[] = rawTables.map((t) => {
      let columns: ColumnInfo[] = [];
      try {
        columns = JSON.parse(t.schema || "[]");
      } catch {}
      return {
        id: t.id,
        layer: t.layer,
        tableName: t.tableName,
        displayName: t.displayName,
        rowsCount: t.rowsCount,
        columns,
      };
    });

    // Generate dynamic suggested prompts based on actual tables
    const suggestions: string[] = [];
    const goldTable = tables.find((t) => t.layer.toUpperCase() === "GOLD") || tables[0];

    if (goldTable) {
      const dateCol = goldTable.columns.find((c) =>
        /date|tgl|waktu|time|day|created/i.test(c.name)
      );
      const numCols = goldTable.columns.filter((c) =>
        /int|float|double|numeric|amount|count|price|temp|vib/i.test(c.type) ||
        /avg|total|count|sum|sales|temp|vib/i.test(c.name)
      );
      const catCol = goldTable.columns.find((c) =>
        /status|category|kategori|type|name|nama|dept|device/i.test(c.name)
      );

      if (dateCol && numCols.length > 0) {
        suggestions.push(`Tampilkan tren ${numCols[0].name.replace(/_/g, " ")} harian`);
      }
      if (catCol && numCols.length > 0) {
        suggestions.push(`Perbandingan ${numCols[0].name.replace(/_/g, " ")} berdasarkan ${catCol.name.replace(/_/g, " ")}`);
      }
      if (catCol) {
        suggestions.push(`Distribusi data berdasarkan ${catCol.name.replace(/_/g, " ")}`);
      }
      if (numCols.length >= 2) {
        suggestions.push(`Bandingkan ${numCols[0].name.replace(/_/g, " ")} dan ${numCols[1].name.replace(/_/g, " ")}`);
      }
    }

    if (suggestions.length === 0) {
      suggestions.push("Tampilkan 10 baris pertama data Lakehouse");
      suggestions.push("Rekap data per kategori");
      suggestions.push("Rata-rata metrik numerik");
    }

    return NextResponse.json({ tables, suggestions });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// ── POST: Ask Question (Text-to-SQL + Auto-Visualizer) ────────────────────────
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const prompt: string = (body.prompt || "").trim();

    // 1. Fetch tables context
    const rawTables = await prisma.lakehouseTable.findMany({
      where: { ...(session.tenantId ? { tenantId: session.tenantId } : {}) },
      orderBy: [{ layer: "desc" }, { tableName: "asc" }], // Gold first
    });

    if (rawTables.length === 0) {
      return NextResponse.json(
        { error: "Belum ada tabel yang terdaftar di Lakehouse. Buat atau jalankan pipeline terlebih dahulu." },
        { status: 400 }
      );
    }

    const tables: TableCatalog[] = rawTables.map((t) => {
      let columns: ColumnInfo[] = [];
      try {
        columns = JSON.parse(t.schema || "[]");
      } catch {}
      return {
        id: t.id,
        layer: t.layer,
        tableName: t.tableName,
        displayName: t.displayName,
        rowsCount: t.rowsCount,
        columns,
      };
    });

    // 2. Generate SQL from the question (client-supplied SQL is deliberately not accepted)
    if (!prompt) {
      return NextResponse.json({ error: "Pertanyaan wajib diisi." }, { status: 400 });
    }

    let targetSql = "";

    // Same provider and model settings as Gaung AI, so the two answer from one source.
    const ai = getAiConfig("copilot");
    if (ai.apiKey) {
      try {
        targetSql = await generateSqlWithLLM(prompt, tables, ai);
      } catch (llmErr) {
        console.warn("[TanyaData] LLM failed, using semantic parser fallback:", llmErr);
      }
    }

    // Fallback: Smart Semantic Heuristic Parser
    const generatedBy = targetSql ? "ai" : "rules";
    if (!targetSql) {
      targetSql = generateSqlWithHeuristics(prompt, tables);
    }

    // 3. Strict Lakehouse SQL Security Guard check (P0-2)
    const allowedTables = new Set(
      tables.map((t) => `${t.layer.toLowerCase()}.${t.tableName.toLowerCase()}`)
    );
    const guardResult = await prepareLakehouseSql(targetSql, allowedTables, session.role);
    if (!guardResult.safe || !guardResult.sanitizedSql) {
      return NextResponse.json(
        { error: guardResult.reason || "Query ditolak oleh security guard." },
        { status: 403 }
      );
    }

    // 4. Execute Query
    let rows: Record<string, unknown>[] = [];
    try {
      rows = await runReadOnlyQuery(guardResult.sanitizedSql);
    } catch (dbErr: any) {
      return NextResponse.json(
        {
          error: `Gagal mengeksekusi SQL: ${dbErr.message}`,
          sql: targetSql,
        },
        { status: 400 }
      );
    }

    // 5. Clean / Normalize Rows (handle BigInt, Date, and Decimal string numbers)
    const cleanedRows = rows.map((row) => {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (typeof v === "bigint") {
          clean[k] = Number(v);
        } else if (v instanceof Date) {
          clean[k] = v.toISOString().split("T")[0];
        } else if (
          v !== null &&
          v !== undefined &&
          !isNaN(Number(v)) &&
          String(v).trim() !== "" &&
          !/^\d{4}-\d{2}-\d{2}/.test(String(v))
        ) {
          clean[k] = Math.round(Number(v) * 100) / 100;
        } else if (typeof v === "number" && !Number.isInteger(v)) {
          clean[k] = Math.round(v * 100) / 100;
        } else {
          clean[k] = v;
        }
      }
      return clean;
    });

    const columns = cleanedRows.length > 0 ? Object.keys(cleanedRows[0]) : [];

    // 6. Deduce Best Chart Visualization
    const visualRecommendation = deduceChartType(cleanedRows, columns);

    // 7. Generate Natural Language Insight Narrative
    const narrative = generateExecutiveNarrative(prompt || "Analisis Data", cleanedRows, visualRecommendation);

    return NextResponse.json({
      success: true,
      prompt,
      sql: targetSql,
      rowCount: cleanedRows.length,
      columns,
      data: cleanedRows,
      visualization: visualRecommendation,
      narrative,
      generatedBy,
    });
  } catch (err: any) {
    console.error("[TanyaData] Execution error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// ── Smart Semantic Heuristic Parser (Offline / Zero-Dep Text-to-SQL) ───────────
function generateSqlWithHeuristics(prompt: string, tables: TableCatalog[]): string {
  const p = prompt.toLowerCase();

  // 1. Pick target table: match by name or keywords
  let selectedTable = tables[0]; // default to first table (usually Gold or Silver)

  for (const t of tables) {
    const tName = t.tableName.toLowerCase();
    const dName = (t.displayName || "").toLowerCase();
    if (p.includes(tName) || (dName && p.includes(dName))) {
      selectedTable = t;
      break;
    }
  }

  const schema = selectedTable.layer.toLowerCase();
  const table = selectedTable.tableName;
  const cols = selectedTable.columns;

  // Find candidates for date, numeric, and categorical columns
  const dateCol = cols.find((c) =>
    /date|tgl|waktu|time|day|created/i.test(c.name)
  );
  const catCol = cols.find((c) =>
    /status|kategori|category|type|name|nama|dept|role|city|device/i.test(c.name)
  );
  const numCols = cols.filter((c) =>
    /int|float|double|numeric|amount|count|price|temp|vib/i.test(c.type) ||
    /avg|total|count|sum|sales|temp|vib|score/i.test(c.name)
  );

  const matchedNumCol = numCols.find((c) => p.includes(c.name.toLowerCase())) || numCols[0];

  // Pattern A: Tren / waktu / per tanggal
  if ((p.includes("tren") || p.includes("harian") || p.includes("tanggal") || p.includes("waktu")) && dateCol) {
    if (matchedNumCol) {
      return `SELECT "${dateCol.name}", AVG("${matchedNumCol.name}") as "${matchedNumCol.name}" FROM "${schema}"."${table}" GROUP BY "${dateCol.name}" ORDER BY "${dateCol.name}" ASC LIMIT 30`;
    }
    return `SELECT "${dateCol.name}", COUNT(*) as total_records FROM "${schema}"."${table}" GROUP BY "${dateCol.name}" ORDER BY "${dateCol.name}" ASC LIMIT 30`;
  }

  // Pattern B: Kategori / status / per kelompok
  if ((p.includes("status") || p.includes("kategori") || p.includes("distribusi") || p.includes("per ")) && catCol) {
    if (matchedNumCol && (p.includes("rata") || p.includes("total") || p.includes("jumlah"))) {
      const agg = (p.includes("rata") || p.includes("avg")) ? "AVG" : "SUM";
      return `SELECT "${catCol.name}", ${agg}("${matchedNumCol.name}") as "${matchedNumCol.name}" FROM "${schema}"."${table}" GROUP BY "${catCol.name}" ORDER BY "${matchedNumCol.name}" DESC LIMIT 20`;
    }
    return `SELECT "${catCol.name}", COUNT(*) as total FROM "${schema}"."${table}" GROUP BY "${catCol.name}" ORDER BY total DESC LIMIT 20`;
  }

  // Pattern C: Tertinggi / Top / Terbesar
  if (p.includes("tertinggi") || p.includes("top") || p.includes("terbesar") || p.includes("maksimum")) {
    if (matchedNumCol) {
      return `SELECT * FROM "${schema}"."${table}" ORDER BY "${matchedNumCol.name}" DESC LIMIT 10`;
    }
  }

  // Pattern D: Rata-rata keseluruhan / agregasi tunggal
  if (p.includes("rata-rata") || p.includes("overall") || p.includes("ringkasan")) {
    if (matchedNumCol) {
      return `SELECT AVG("${matchedNumCol.name}") as "avg_${matchedNumCol.name}", MIN("${matchedNumCol.name}") as "min_${matchedNumCol.name}", MAX("${matchedNumCol.name}") as "max_${matchedNumCol.name}", COUNT(*) as "total_baris" FROM "${schema}"."${table}"`;
    }
  }

  // Default: SELECT * with reasonable limit
  return `SELECT * FROM "${schema}"."${table}" LIMIT 25`;
}

// ── LLM Text-to-SQL Generator ─────────────────────────────────────────────────
async function generateSqlWithLLM(prompt: string, tables: TableCatalog[], ai: AiConfig): Promise<string> {
  const schemaSummary = tables.map((t) => {
    const cols = t.columns.map((c) => `  - ${c.name} (${c.type})`).join("\n");
    return `Tabel: "${t.layer.toLowerCase()}"."${t.tableName}"\nKolom:\n${cols}`;
  }).join("\n\n");

  const systemMsg = `Kamu adalah pakar PostgreSQL dan data analyst. Tugasmu adalah mengonversi pertanyaan user ke SQL SELECT query yang valid dan optimal.
DATABASE SCHEMAS:
${schemaSummary}

ATURAN WAJIB:
1. Hanya keluarkan kode SQL tanpa markdown backtick, tanpa penjelasan lain.
2. Gunakan nama skema dan nama tabel dengan tanda kutip ganda (contoh: "gold"."iot_daily_metrics").
3. Hanya perintah SELECT read-only.
4. Berikan LIMIT maksimal 50 jika tidak ada klausa LIMIT.`;

  const resp = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      messages: [
        { role: "system", content: systemMsg },
        { role: "user", content: prompt },
      ],
      temperature: 0.1,
    }),
  });

  if (!resp.ok) {
    throw new Error(`LLM API returned ${resp.status}`);
  }

  const data = await resp.json();
  let sql = (data.choices?.[0]?.message?.content || "").trim();
  sql = sql.replace(/^```(sql)?/i, "").replace(/```$/i, "").trim();
  return sql;
}

// ── Visualization Type Deduction ──────────────────────────────────────────────
interface ChartConfig {
  type: "LINE_CHART" | "BAR_CHART" | "AREA_CHART" | "PIE_CHART" | "KPI_CARD" | "TABLE";
  xKey?: string;
  yKeys: string[];
  title?: string;
}

function deduceChartType(rows: Record<string, unknown>[], columns: string[]): ChartConfig {
  if (rows.length === 0 || columns.length === 0) {
    return { type: "TABLE", yKeys: [] };
  }

  // 1. Single row with 1-4 numeric metrics -> KPI_CARD
  if (rows.length === 1) {
    const numericCols = columns.filter((col) => typeof rows[0][col] === "number");
    if (numericCols.length > 0) {
      return { type: "KPI_CARD", yKeys: numericCols };
    }
  }

  // Find candidate X column (date, timestamp, or string category)
  let dateCol = columns.find((c) =>
    /date|tgl|day|waktu|month|tahun|year/i.test(c) ||
    (typeof rows[0][c] === "string" && /[-/]/.test(String(rows[0][c])) && !isNaN(Date.parse(String(rows[0][c]))))
  );

  let catCol = columns.find((c) =>
    typeof rows[0][c] === "string" && !/date|tgl|waktu/i.test(c)
  );

  const numericCols = columns.filter((c) => typeof rows[0][c] === "number");

  // Timeseries / Trends -> LINE_CHART or AREA_CHART
  if (dateCol && numericCols.length > 0) {
    return {
      type: "LINE_CHART",
      xKey: dateCol,
      yKeys: numericCols.slice(0, 3),
    };
  }

  // Categorical Distribution -> PIE_CHART (if <= 6 slices) or BAR_CHART
  if (catCol && numericCols.length > 0) {
    if (rows.length <= 6 && numericCols.length === 1) {
      return {
        type: "PIE_CHART",
        xKey: catCol,
        yKeys: [numericCols[0]],
      };
    }
    return {
      type: "BAR_CHART",
      xKey: catCol,
      yKeys: numericCols.slice(0, 3),
    };
  }

  // Multiple numeric columns without category -> BAR_CHART by index
  if (numericCols.length > 0 && columns.length > 1) {
    const nonNumeric = columns.find((c) => !numericCols.includes(c));
    return {
      type: "BAR_CHART",
      xKey: nonNumeric || columns[0],
      yKeys: numericCols.slice(0, 3),
    };
  }

  return { type: "TABLE", yKeys: [] };
}

// ── Executive Narrative Generator ─────────────────────────────────────────────
function generateExecutiveNarrative(
  prompt: string,
  rows: Record<string, unknown>[],
  cfg: ChartConfig
): string {
  if (rows.length === 0) {
    return "Tidak ada data yang cocok dengan kriteria pertanyaan.";
  }

  const count = rows.length;
  const numKey = cfg.yKeys[0];

  if (cfg.type === "KPI_CARD" && numKey) {
    const val = rows[0][numKey];
    return `Berdasarkan query, nilai indikator **${numKey.replace(/_/g, " ")}** tercatat sebesar **${val}**.`;
  }

  if (numKey) {
    const values = rows.map((r) => Number(r[numKey])).filter((v) => !isNaN(v));
    if (values.length > 0) {
      const maxVal = Math.max(...values);
      const minVal = Math.min(...values);
      const avgVal = (values.reduce((a, b) => a + b, 0) / values.length).toFixed(2);

      return `Ditemukan **${count} baris data**. Metrik utama **${numKey.replace(/_/g, " ")}** memiliki nilai rata-rata **${avgVal}**, dengan nilai tertinggi sebesar **${maxVal}** dan terendah **${minVal}**. Visualisasi ${cfg.type === "LINE_CHART" ? "garis tren" : cfg.type === "PIE_CHART" ? "diagram lingkaran" : "diagram batang"} di atas menggambarkan sebaran datanya.`;
    }
  }

  return `Menampilkan **${count} data record** sesuai dengan penelusuran *"${prompt}"*.`;
}
