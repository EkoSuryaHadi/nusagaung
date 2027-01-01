import { callChatCompletion, stripMarkdownCodeFence } from "@/lib/ai/gateway";

export interface TableCatalogForSql {
  layer: string;
  tableName: string;
  columns: { name: string; type: string }[];
}

export async function generateSqlWithLLM(
  prompt: string,
  tables: TableCatalogForSql[],
  tenantId?: number | null
): Promise<string> {
  const schemaSummary = tables
    .map((t) => {
      const cols = t.columns.map((c) => `  - ${c.name} (${c.type})`).join("\n");
      return `Tabel: "${t.layer.toLowerCase()}"."${t.tableName}"\nKolom:\n${cols}`;
    })
    .join("\n\n");

  const systemMsg = `Kamu adalah pakar PostgreSQL dan data analyst. Tugasmu adalah mengonversi pertanyaan user ke SQL SELECT query yang valid dan optimal.
DATABASE SCHEMAS:
${schemaSummary}

ATURAN WAJIB:
1. Hanya keluarkan kode SQL tanpa markdown backtick, tanpa penjelasan lain.
2. Gunakan nama skema dan nama tabel dengan tanda kutip ganda (contoh: "gold"."iot_daily_metrics").
3. Hanya perintah SELECT read-only.
4. Berikan LIMIT maksimal 50 jika tidak ada klausa LIMIT.`;

  const res = await callChatCompletion({
    feature: "tanya_data",
    tenantId,
    messages: [
      { role: "system", content: systemMsg },
      { role: "user", content: prompt },
    ],
    temperature: 0.1,
    timeoutMs: 25000,
  });

  if (!res.ok) {
    throw new Error(res.notice || `LLM API returned ${res.status ?? "error"}`);
  }

  return stripMarkdownCodeFence(res.content || "");
}
