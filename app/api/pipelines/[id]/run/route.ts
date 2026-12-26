import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { findRunnablePipeline, PipelineAccessError, startPipelineRun } from "@/lib/pipeline-runner";
import { jobQueue } from "@/lib/queue";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const pipelineId = parseInt(id, 10);
  if (isNaN(pipelineId)) {
    return NextResponse.json({ error: "Invalid pipeline ID" }, { status: 400 });
  }

  const pipeline = await findRunnablePipeline({
    id: pipelineId,
    userId: session.userId,
    ...(session.tenantId ? { tenantId: session.tenantId } : {}),
  });

  if (!pipeline) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Detect optional async mode (Prefer: respond-async header or { async: true } body)
  let asyncMode = req.headers.get("prefer")?.includes("respond-async") || false;
  if (!asyncMode) {
    try {
      const body = await req.json();
      if (body && body.async === true) asyncMode = true;
    } catch {
      // Empty or non-JSON body is valid for default sync-queued execution
    }
  }

  try {
    const { run, finished } = await startPipelineRun(pipeline, session.tenantId);
    if (asyncMode) {
      return NextResponse.json(
        {
          id: run.id,
          runId: run.id,
          pipelineId: pipeline.id,
          status: "PENDING",
          queue: jobQueue.getQueueStats(),
        },
        { status: 202 }
      );
    }
    return NextResponse.json(await finished);
  } catch (error: any) {
    const status = error instanceof PipelineAccessError ? 403 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
