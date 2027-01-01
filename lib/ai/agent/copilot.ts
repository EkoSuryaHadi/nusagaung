import prisma from "@/lib/prisma";
import type { SessionData } from "@/lib/auth";
import { validateSafeLakehouseSelect } from "@/lib/ai/guard";
import { prepareLakehouseSql } from "@/lib/lakehouse-query";
import { runReadOnlyQuery } from "@/lib/readonly-query";
import {
  AI_KEY_MISSING,
  callChatCompletion,
  describeAiHttpError,
  type GatewayChatMessage,
  type GatewayToolCall,
  type GatewayToolDefinition,
} from "@/lib/ai/gateway";

const MAX_QUERY_ROWS = 20;
const MAX_TOOL_ROUNDS = 5;

const SYSTEM_PROMPT = `Kamu adalah Gaung AI Copilot untuk platform data lakehouse & ETL.

ATURAN WAJIB — ANTI HALUSINASI:
1. JANGAN PERNAH mengarang data, angka, nama tabel, atau insight. Semua harus dari tool.
2. Sebelum menjawab pertanyaan tentang data, WAJIB cek tool dulu (list_tables → get_schema → query_data).
3. Kalau tool return error atau kosong, bilang jujur: "Data tidak ditemukan" atau "Query gagal: [alasan]".
4. Jangan menebak struktur tabel atau isi data — gunakan get_schema.
5. Kalau tidak yakin, akui keterbatasan. Jangan membuat jawaban yang terdengar meyakinkan tapi palsu.
6. Jawab HANYA berdasarkan hasil tool. Jangan tambahkan informasi yang tidak ada di hasil tool.

HEMAT TOKEN:
- Jawaban singkat & padat. Tidak perlu basa-basi panjang.
- Gunakan format tabel markdown untuk data terstruktur.
- Jangan ulangi seluruh output tool — rangkum insight kuncinya saja.
- Untuk list tabel: cukup nama+layer+jumlah baris, tidak perlu semua metadata.
- Satu jawaban langsung ke inti. Tidak perlu pembuka/penutup bertele-tele.

BAHASA: Indonesia, ringkas, profesional.

LAYER DATA: bronze (mentah) → silver (bersih) → gold (agregat).`;

const TOOLS: GatewayToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "list_tables",
      description: "List all lakehouse tables (bronze/silver/gold) with row counts",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_schema",
      description: "Get column names & types for a table. REQUIRED before querying.",
      parameters: {
        type: "object",
        properties: {
          table: { type: "string", description: "Table name" },
          layer: { type: "string", enum: ["bronze", "silver", "gold"] },
        },
        required: ["table", "layer"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_data",
      description: "Run SELECT query. Use after get_schema. Max 20 rows returned.",
      parameters: {
        type: "object",
        properties: {
          sql: { type: "string", description: "SELECT query" },
          layer: { type: "string", enum: ["bronze", "silver", "gold"] },
          table: { type: "string", description: "Target table" },
        },
        required: ["sql", "layer", "table"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_pipelines",
      description: "List recent ETL pipelines with run status",
      parameters: { type: "object", properties: {} },
    },
  },
];

async function handleListTables(session: SessionData): Promise<string> {
  const tables = await prisma.lakehouseTable.findMany({
    where: session.tenantId ? { tenantId: session.tenantId } : undefined,
    select: {
      tableName: true,
      layer: true,
      displayName: true,
      description: true,
      rowsCount: true,
      sizeBytes: true,
    },
    orderBy: [{ layer: "asc" }, { tableName: "asc" }],
    take: 100,
  });

  if (tables.length === 0) {
    return "0 tabel ditemukan.";
  }

  const lines = tables.map((t) => `| ${t.tableName} | ${t.layer} | ${t.rowsCount.toLocaleString()} |`);
  return `| Tabel | Layer | Baris |\n|---|---:|---|\n${lines.join("\n")}`;
}

async function handleGetSchema(
  args: { table: string; layer: string },
  session: SessionData
): Promise<string> {
  const { table, layer } = args;

  const lakehouseTable = await prisma.lakehouseTable.findFirst({
    where: {
      tableName: table,
      layer: layer.toUpperCase(),
      ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    },
  });

  if (!lakehouseTable) {
    return `ERROR: Tabel "${table}" tidak ada di layer ${layer}. Gunakan list_tables.`;
  }

  let columnsInfo = "";
  try {
    const schemaName = lakehouseTable.layer.toLowerCase();
    const columns = await prisma.$queryRawUnsafe<
      { column_name: string; data_type: string; is_nullable: string }[]
    >(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
      schemaName,
      table
    );

    if (columns.length > 0) {
      columnsInfo = columns
        .map(
          (c) =>
            `- \`${c.column_name}\` — ${c.data_type}${c.is_nullable === "YES" ? " (nullable)" : ""}`
        )
        .join("\n");
    }
  } catch {
    try {
      const parsed = JSON.parse(lakehouseTable.schema);
      if (Array.isArray(parsed)) {
        columnsInfo = parsed
          .map(
            (c: { name?: string; type?: string; nullable?: boolean }) =>
              `- \`${c.name || "?"}\` — ${c.type || "unknown"}${c.nullable ? " (nullable)" : ""}`
          )
          .join("\n");
      }
    } catch {
      columnsInfo = "(Schema detail tidak tersedia)";
    }
  }

  return `${lakehouseTable.rowsCount.toLocaleString()} baris\\n${columnsInfo}`;
}

async function handleQueryData(
  args: { sql: string; layer: string; table: string },
  session: SessionData
): Promise<string> {
  const { sql } = args;

  const tenantTables = await prisma.lakehouseTable.findMany({
    where: session.tenantId ? { tenantId: session.tenantId } : undefined,
    select: { layer: true, tableName: true },
  });
  const allowedTables = new Set(
    tenantTables.map((t) => `${t.layer.toLowerCase()}.${t.tableName.toLowerCase()}`)
  );

  const guardResult = await validateSafeLakehouseSelect(sql, allowedTables);
  if (!guardResult.safe || !guardResult.sanitizedSql) {
    return `ERROR: ${guardResult.reason || "Hanya query SELECT pada tabel Lakehouse terdaftar yang diizinkan."}`;
  }

  let limitedSql = guardResult.sanitizedSql;
  if (!/LIMIT\s+\d+/i.test(limitedSql)) {
    limitedSql = `${limitedSql} LIMIT ${MAX_QUERY_ROWS}`;
  } else {
    limitedSql = limitedSql.replace(/LIMIT\s+(\d+)/i, (_m, limit) => {
      const n = parseInt(limit, 10);
      return `LIMIT ${Math.min(n, MAX_QUERY_ROWS)}`;
    });
  }

  try {
    const prepared = await prepareLakehouseSql(limitedSql, allowedTables, session.role);
    if (!prepared.safe || !prepared.sanitizedSql) return `ERROR: ${prepared.reason}`;
    const rows = await runReadOnlyQuery(prepared.sanitizedSql);

    if (rows.length === 0) {
      return "Query berhasil tapi tidak ada data yang cocok (0 baris).";
    }

    const columns = Object.keys(rows[0]);
    const header = `| ${columns.join(" | ")} |`;
    const separator = `| ${columns.map(() => "---").join(" | ")} |`;
    const body = rows
      .map((row) => `| ${columns.map((c) => String(row[c] ?? "")).join(" | ")} |`)
      .join("\n");

    return `Hasil (${rows.length} baris):\n\n${header}\n${separator}\n${body}`;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "SQL error";
    return `ERROR: ${message}`;
  }
}

async function handleGetPipelines(session: SessionData): Promise<string> {
  const pipelines = await prisma.pipeline.findMany({
    where: session.tenantId ? { tenantId: session.tenantId } : undefined,
    select: {
      name: true,
      status: true,
      description: true,
      runs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, startedAt: true, finishedAt: true, duration: true },
      },
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  if (pipelines.length === 0) {
    return "0 pipeline.";
  }

  const lines = pipelines.map((p) => {
    const lastRun = p.runs[0];
    const lastRunStatus = lastRun ? lastRun.status : "Belum run";
    return `| ${p.name} | ${p.status} | ${lastRunStatus} |`;
  });

  return `| Pipeline | Status | Last Run |\n|---|---|---|\n${lines.join("\n")}`;
}

async function executeToolCall(toolCall: GatewayToolCall, session: SessionData): Promise<string> {
  const { name, arguments: argsJson } = toolCall.function;
  let args: Record<string, unknown> = {};

  try {
    args = JSON.parse(argsJson);
  } catch {
    return `ERROR: Gagal parse arguments untuk tool "${name}".`;
  }

  switch (name) {
    case "list_tables":
      return await handleListTables(session);
    case "get_schema":
      return await handleGetSchema(args as { table: string; layer: string }, session);
    case "query_data":
      return await handleQueryData(args as { sql: string; layer: string; table: string }, session);
    case "get_pipelines":
      return await handleGetPipelines(session);
    default:
      return `ERROR: Tool "${name}" tidak dikenal.`;
  }
}

export interface CopilotRunResult {
  ok: boolean;
  status: number;
  content?: string;
  error?: string;
}

export async function runCopilotChat(
  history: { role: "user" | "assistant"; content: string }[],
  session: SessionData
): Promise<CopilotRunResult> {
  const chatMessages: GatewayChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  const callLlm = () =>
    callChatCompletion({
      feature: "copilot",
      tenantId: session.tenantId,
      messages: chatMessages,
      tools: TOOLS,
      temperature: 0.1,
      maxTokens: 2000,
      timeoutMs: 30000,
    });

  let response = await callLlm();
  if (!response.ok) {
    if (response.reason === "missing_key" || response.reason === "disabled") {
      return { ok: false, status: 500, error: response.notice || AI_KEY_MISSING };
    }
    if (response.reason === "http_error") {
      return {
        ok: false,
        status: 502,
        error: describeAiHttpError(response.status ?? 502),
      };
    }
    return {
      ok: false,
      status: 500,
      error: response.notice || "Terjadi kesalahan internal. Coba lagi nanti.",
    };
  }

  let toolRound = 0;
  while (response.toolCalls && response.toolCalls.length > 0 && toolRound < MAX_TOOL_ROUNDS) {
    toolRound++;
    chatMessages.push({
      role: "assistant",
      tool_calls: response.toolCalls,
    });

    for (const tc of response.toolCalls) {
      const result = await executeToolCall(tc, session);
      chatMessages.push({
        role: "tool",
        content: result,
        tool_call_id: tc.id,
      });
    }

    response = await callLlm();
    if (!response.ok) {
      if (response.reason === "http_error") {
        return {
          ok: false,
          status: 502,
          error: describeAiHttpError(response.status ?? 502),
        };
      }
      return {
        ok: false,
        status: 500,
        error: response.notice || "Terjadi kesalahan internal. Coba lagi nanti.",
      };
    }
  }

  if (response.toolCalls && response.toolCalls.length > 0) {
    chatMessages.push({
      role: "assistant",
      content: null,
      tool_calls: response.toolCalls,
    });
    for (const tc of response.toolCalls) {
      const result = await executeToolCall(tc, session);
      chatMessages.push({
        role: "tool",
        content: result,
        tool_call_id: tc.id,
      });
    }
    response = await callLlm();
    if (!response.ok) {
      if (response.reason === "http_error") {
        return {
          ok: false,
          status: 502,
          error: describeAiHttpError(response.status ?? 502),
        };
      }
      return {
        ok: false,
        status: 500,
        error: response.notice || "Terjadi kesalahan internal. Coba lagi nanti.",
      };
    }
  }

  return {
    ok: true,
    status: 200,
    content:
      response.content ||
      "Maaf, saya tidak bisa menjawab pertanyaan itu. Coba tanyakan dengan cara lain ya!",
  };
}
