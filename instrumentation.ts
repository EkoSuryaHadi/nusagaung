/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startScheduler } = await import("@/lib/scheduler");
  startScheduler();
  const { recoverStreamJournal } = await import("@/lib/streaming-buffer");
  await recoverStreamJournal().catch((err) => console.error("[StreamBuffer] Recovery failed:", err));
}
