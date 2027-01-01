import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runCopilotChat } from "@/lib/ai/agent/copilot";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { messages: userMessages, conversationId } = body as {
      messages?: { role: string; content: string }[];
      conversationId?: string;
    };

    // Only user/assistant turns come from the client; system and tool messages are ours.
    const history = (Array.isArray(userMessages) ? userMessages : [])
      .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    if (history.length === 0) {
      return NextResponse.json({ error: "messages array is required" }, { status: 400 });
    }

    const result = await runCopilotChat(history, session);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      content: result.content,
      conversationId: conversationId || null,
    });
  } catch (err) {
    console.error("[copilot/chat] Error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal. Coba lagi nanti." },
      { status: 500 }
    );
  }
}
