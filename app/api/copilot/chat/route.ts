import { NextRequest, NextResponse } from "next/server";
import { getSession, type SessionData } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { validateSafeLakehouseSelect } from "@/lib/ai-sql-guard";
import { prepareLakehouseSql } from "@/lib/lakehouse-query";
import { getAiConfig } from "@/lib/ai-config";
import { AI_KEY_MISSING, describeAiHttpError } from "@/lib/ai-status";
import { runReadOnlyQuery } from "@/lib/readonly-query";

// ── Config ──────────────────────────────────────────────────────
const MAX_QUERY_ROWS = 20;

// ── Types ───────────────────────────────────────────────────────
interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
}

// ── System Prompt ───────────────────────────────────────────────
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

// ── Tool Definitions ────────────────────────────────────────────
const TOOLS: ToolDefinition[] = [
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

// ── Tool Handlers (Tenant-Scoped + P0-2 SQL Guard) ──────────────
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

  const lines = tables.map(t => `| ${t.tableName} | ${t.layer} | ${t.rowsCount.toLocaleString()} |`);
  return `| Tabel | Layer | Baris |\n|---|---:|---|\n${lines.join("\n")}`;
}

async function handleGetSchema(
  args: { table: string; layer: string },
  session: SessionData
): Promise<string> {
  const { table, layer } = args;

  // Look up the table metadata from LakehouseTable (tenant-scoped)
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

  // Try to get column info from information_schema using actual layer schema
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
    // Fallback: use the stored schema JSON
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

  return (
    `${lakehouseTable.rowsCount.toLocaleString()} baris\\n` +
    `${columnsInfo}`
  );
}

async function handleQueryData(
  args: { sql: string; layer: string; table: string },
  session: SessionData
): Promise<string> {
  const { sql } = args;

  // Build tenant-scoped whitelist of allowed Lakehouse tables
  const tenantTables = await prisma.lakehouseTable.findMany({
    where: session.tenantId ? { tenantId: session.tenantId } : undefined,
    select: { layer: true, tableName: true },
  });
  const allowedTables = new Set(
    tenantTables.map((t) => `${t.layer.toLowerCase()}.${t.tableName.toLowerCase()}`)
  );

  // Strict security guard: only SELECT/WITH on tenant's registered bronze/silver/gold tables
  const guardResult = await validateSafeLakehouseSelect(sql, allowedTables);
  if (!guardResult.safe || !guardResult.sanitizedSql) {
    return `ERROR: ${guardResult.reason || "Hanya query SELECT pada tabel Lakehouse terdaftar yang diizinkan."}`;
  }

  // Enforce row limit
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
    // Re-validated and, for non-ADMIN roles, rewritten to read masked PII.
    const prepared = await prepareLakehouseSql(limitedSql, allowedTables, session.role);
    if (!prepared.safe || !prepared.sanitizedSql) return `ERROR: ${prepared.reason}`;
    const rows = await runReadOnlyQuery(prepared.sanitizedSql);

    if (rows.length === 0) {
      return "Query berhasil tapi tidak ada data yang cocok (0 baris).";
    }

    // Format as markdown table
    const columns = Object.keys(rows[0]);
    const header = `| ${columns.join(" | ")} |`;
    const separator = `| ${columns.map(() => "---").join(" | ")} |`;
    const body = rows
      .map((row) => `| ${columns.map((c) => String(row[c] ?? "")).join(" | ")} |`)
      .join("\n");

    return `Hasil (${rows.length} baris):\n\n${header}\n${separator}\n${body}`;
  } catch (err: any) {
    return `ERROR: ${err.message || "SQL error"}`;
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
    const lastRunStatus = lastRun
      ? lastRun.status
      : "Belum run";
    return `| ${p.name} | ${p.status} | ${lastRunStatus} |`;
  });

  return `| Pipeline | Status | Last Run |\n|---|---|---|\n${lines.join("\n")}`;
}

// ── Execute a single tool call ──────────────────────────────────
async function executeToolCall(toolCall: ToolCall, session: SessionData): Promise<string> {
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

// ── DeepSeek API Call ───────────────────────────────────────────
async function callDeepSeek(
  messages: ChatMessage[],
  withTools: boolean = true
): Promise<{
  content: string | null;
  toolCalls: ToolCall[] | null;
  finishReason: string;
}> {
  const { apiKey, baseUrl, model } = getAiConfig("copilot");
  if (!apiKey) {
    throw new Error("AI API key is not configured");
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.1,
    max_tokens: 2000,
  };

  if (withTools) {
    body.tools = TOOLS;
    body.tool_choice = "auto";
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`DeepSeek API error (${res.status}): ${err}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  const message = choice?.message;

  return {
    content: message?.content || null,
    toolCalls: message?.tool_calls || null,
    finishReason: choice?.finish_reason || "stop",
  };
}

// ── POST Handler ────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    // 1. Auth check
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 2. Parse body
    const body = await req.json();
    const { messages: userMessages, conversationId } = body as {
      messages?: { role: string; content: string }[];
      conversationId?: string;
    };

    // Only user/assistant turns come from the client; system and tool messages are ours.
    const history = (Array.isArray(userMessages) ? userMessages : []).filter(
      (m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string"
    );

    if (history.length === 0) {
      return NextResponse.json(
        { error: "messages array is required" },
        { status: 400 }
      );
    }

    // 3. Build message array
    const chatMessages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })),
    ];

    // 4. First call to DeepSeek (with tools)
    let response = await callDeepSeek(chatMessages, true);

    // 5. Handle tool calls loop
    const MAX_TOOL_ROUNDS = 5;
    let toolRound = 0;

    while (response.toolCalls && response.toolCalls.length > 0 && toolRound < MAX_TOOL_ROUNDS) {
      toolRound++;

      // Add the assistant message with tool calls (omit content field)
      const msg: ChatMessage = {
        role: "assistant",
        tool_calls: response.toolCalls,
      } as ChatMessage;
      chatMessages.push(msg);

      // Execute each tool call and add results
      for (const tc of response.toolCalls) {
        const result = await executeToolCall(tc, session);
        chatMessages.push({
          role: "tool",
          content: result,
          tool_call_id: tc.id,
        });
      }

      // Call DeepSeek again with tool results
      response = await callDeepSeek(chatMessages, true);
    }

    // 6. If max rounds reached with pending tool_calls, return what we have
    if (response.toolCalls && response.toolCalls.length > 0) {
      // Execute remaining tool calls to satisfy the messages, then call one more time
      chatMessages.push({
        role: "assistant",
        content: null,
        tool_calls: response.toolCalls,
      } as ChatMessage);
      for (const tc of response.toolCalls) {
        const result = await executeToolCall(tc, session);
        chatMessages.push({
          role: "tool",
          content: result,
          tool_call_id: tc.id,
        });
      }
      response = await callDeepSeek(chatMessages, true);
    }

    // 7. Return final response
    return NextResponse.json({
      content:
        response.content || "Maaf, saya tidak bisa menjawab pertanyaan itu. Coba tanyakan dengan cara lain ya!",
      conversationId: conversationId || null,
    });
  } catch (err: any) {
    console.error("[copilot/chat] Error:", err);

    // Distinguish API key errors
    if (err.message?.includes("API key")) {
      return NextResponse.json(
        { error: AI_KEY_MISSING },
        { status: 500 }
      );
    }

    // DeepSeek API errors
    if (err.message?.includes("DeepSeek API error")) {
      const status = Number(/API error \((\d+)\)/.exec(err.message)?.[1]);
      return NextResponse.json({ error: describeAiHttpError(status) }, { status: 502 });
    }

    return NextResponse.json(
      { error: "Terjadi kesalahan internal. Coba lagi nanti." },
      { status: 500 }
    );
  }
}
