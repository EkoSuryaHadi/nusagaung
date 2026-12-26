import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cronProblem, nextRun, SCHEDULE_TIMEZONE } from "@/lib/schedule";

/** Sets or clears (empty string) the schedule of a pipeline the caller owns. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "ID tidak valid" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const cron = String(body?.cron ?? "").trim();
  const problem = cron ? cronProblem(cron) : null;
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const { count } = await prisma.pipeline.updateMany({
    where: { id, userId: session.userId, ...(session.tenantId ? { tenantId: session.tenantId } : {}) },
    data: { schedule: cron || null },
  });
  if (count === 0) return NextResponse.json({ error: "Pipeline tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ cron, nextRunAt: cron ? nextRun(cron) : null, timezone: SCHEDULE_TIMEZONE });
}
