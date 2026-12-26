import { Cron } from "croner";

/** Schedules run in this time zone, whatever the server's clock is set to. */
export const SCHEDULE_TIMEZONE = process.env.SCHEDULER_TIMEZONE || "Asia/Jakarta";

/** Null when the expression is valid, otherwise what to tell the user. */
export function cronProblem(expression: string): string | null {
  if (expression.trim().split(/\s+/).length !== 5) {
    return "Jadwal harus berisi 5 bagian: menit, jam, tanggal, bulan, hari.";
  }
  try {
    const next = new Cron(expression, { timezone: SCHEDULE_TIMEZONE, paused: true }).nextRun();
    return next ? null : "Jadwal ini tidak pernah berjalan.";
  } catch {
    return "Format jadwal tidak dikenali.";
  }
}

export function nextRun(expression: string, after = new Date()): Date | null {
  try {
    return new Cron(expression, { timezone: SCHEDULE_TIMEZONE, paused: true }).nextRun(after);
  } catch {
    return null;
  }
}
