import { sendPipelineAlert } from "@/lib/alerting";
import { findRunnablePipeline, startPipelineRun } from "@/lib/pipeline-runner";
import { prisma } from "@/lib/prisma";
import { nextRun } from "@/lib/schedule";
import { SyncInProgressError, syncSource } from "@/lib/source-sync";

/**
 * Runs scheduled source syncs and pipelines inside the app. Every due run is claimed in the
 * database first, so several app instances never run the same one twice. Runs missed while the
 * app was down are caught up once, not once per missed time.
 */

const TICK_MS = 30_000;
/** Minutes to wait before each new attempt of a failed run */
const RETRY_MINUTES = [1, 5, 15];
/** A claimed run that is still unfinished after this long belonged to an instance that died. */
const LEASE_MS = 2 * 60 * 60_000;

type Kind = "SOURCE" | "PIPELINE";
interface Scheduled {
  kind: Kind;
  refId: number;
  name: string;
  cron: string;
}

const readCron = (config: string): string => {
  try {
    return String(JSON.parse(config || "{}").syncCron || "").trim();
  } catch {
    return "";
  }
};

async function listScheduled(): Promise<Scheduled[]> {
  const sources = await prisma.dataSource.findMany({
    where: { type: { in: ["DATABASE", "GOOGLE_SHEETS"] }, config: { contains: '"syncCron"' }, status: { not: "ARCHIVED" } },
    select: { id: true, name: true, config: true },
  });
  // With Airflow, its own DAG starts the pipelines.
  const pipelines =
    process.env.USE_AIRFLOW === "true"
      ? []
      : await prisma.pipeline.findMany({
          where: { schedule: { not: null }, status: { not: "PAUSED" } },
          select: { id: true, name: true, schedule: true },
        });
  return [
    ...sources.map((s) => ({ kind: "SOURCE" as const, refId: s.id, name: s.name, cron: readCron(s.config) })),
    ...pipelines.map((p) => ({ kind: "PIPELINE" as const, refId: p.id, name: p.name, cron: (p.schedule ?? "").trim() })),
  ].filter((item) => item.cron !== "");
}

async function execute({ kind, refId }: Scheduled): Promise<void> {
  if (kind === "SOURCE") {
    const result = await syncSource(refId);
    if (result.silverError) throw new Error(`Data masuk ke Bronze, tetapi gagal dibersihkan: ${result.silverError}`);
    return;
  }
  const pipeline = await findRunnablePipeline({ id: refId });
  if (!pipeline) return;
  const { finished } = await startPipelineRun(pipeline, pipeline.tenantId);
  const run = await finished;
  if (run.status !== "SUCCESS") throw new Error(run.errorMessage || "Pipeline gagal");
}

async function runClaimed(item: Scheduled, attempt: number, now: Date): Promise<void> {
  const where = { kind_refId: { kind: item.kind, refId: item.refId } };
  const upcoming = nextRun(item.cron, now) ?? new Date(now.getTime() + 24 * 60 * 60_000);
  try {
    await execute(item);
    await prisma.scheduleState.update({
      where,
      data: { nextRunAt: upcoming, attempts: 0, lastStatus: "SUCCESS", lastError: null },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const busy = err instanceof SyncInProgressError;
    const waitMinutes = busy ? 1 : RETRY_MINUTES[attempt];
    const retryAt = waitMinutes === undefined ? null : new Date(Date.now() + waitMinutes * 60_000);
    // The next regular run is as good as a retry when it comes first.
    const retry = retryAt !== null && retryAt < upcoming;
    await prisma.scheduleState.update({
      where,
      data: {
        nextRunAt: retry ? retryAt : upcoming,
        attempts: retry ? attempt + (busy ? 0 : 1) : 0,
        lastStatus: retry ? "RETRYING" : "FAILED",
        lastError: message.slice(0, 2000),
      },
    });
    console.error(`[Scheduler] ${item.kind} ${item.refId} (${item.name}) failed: ${message}`);
    // A pipeline run already reports its own failure.
    if (!retry && item.kind === "SOURCE" && !busy) {
      await sendPipelineAlert({
        pipelineId: 0,
        pipelineName: `Sinkronisasi: ${item.name}`,
        runId: item.refId,
        status: "FAILED",
        errorMessage: message,
      });
    }
  }
}

/** Starts everything that is due. Returns the started runs so tests can wait for them. */
export async function schedulerTick(now = new Date()): Promise<Promise<void>[]> {
  const items = await listScheduled();
  const states = await prisma.scheduleState.findMany();
  const byKey = new Map(states.map((s) => [`${s.kind}:${s.refId}`, s]));
  const wanted = new Set(items.map((i) => `${i.kind}:${i.refId}`));
  const orphans = states.filter((s) => !wanted.has(`${s.kind}:${s.refId}`)).map((s) => s.id);
  if (orphans.length > 0) await prisma.scheduleState.deleteMany({ where: { id: { in: orphans } } });

  const started: Promise<void>[] = [];
  for (const item of items) {
    const state = byKey.get(`${item.kind}:${item.refId}`);
    if (!state || state.cron !== item.cron) {
      const upcoming = nextRun(item.cron, now);
      if (!upcoming) continue;
      const fresh = { cron: item.cron, nextRunAt: upcoming, attempts: 0 };
      await prisma.scheduleState.upsert({
        where: { kind_refId: { kind: item.kind, refId: item.refId } },
        update: fresh,
        create: { kind: item.kind, refId: item.refId, ...fresh },
      });
      continue;
    }
    if (state.nextRunAt > now) continue;
    // Moving nextRunAt claims the run: a second instance no longer matches the old value.
    const claimed = await prisma.scheduleState.updateMany({
      where: { id: state.id, nextRunAt: state.nextRunAt },
      data: { nextRunAt: new Date(now.getTime() + LEASE_MS), lastRunAt: now, lastStatus: "RUNNING" },
    });
    if (claimed.count === 1) started.push(runClaimed(item, state.attempts, now));
  }
  return started;
}

const globalForScheduler = globalThis as unknown as { gaungScheduler?: NodeJS.Timeout };

export function startScheduler(): void {
  if (globalForScheduler.gaungScheduler || process.env.SCHEDULER_ENABLED === "false") return;
  let busy = false;
  let lastMaintenance = 0;
  globalForScheduler.gaungScheduler = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await schedulerTick();
      if (Date.now() - lastMaintenance > 24 * 60 * 60_000) {
        lastMaintenance = Date.now();
        const { cleanLake } = await import("@/lib/lake");
        await cleanLake();
      }
    } catch (err) {
      console.error("[Scheduler] Tick failed:", err);
    } finally {
      busy = false;
    }
  }, TICK_MS);
  console.log("[Scheduler] Started.");
}
