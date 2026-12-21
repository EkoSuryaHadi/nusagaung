import crypto from "crypto";
import { incrementCounter, peekCounter, clearCounter } from "./rate-limit";

/**
 * Failed-login throttling. Only failures are counted (successful logins never consume budget).
 *
 *  - per email + client IP: a guesser at one address is locked out quickly
 *  - per email (any IP):    slows distributed guessing against a single account, with a
 *                            higher ceiling so an attacker cannot cheaply lock a victim out
 *
 * Unknown emails are counted exactly like real ones, so lockouts do not reveal which
 * accounts exist.
 */
const int = (v: string | undefined, d: number) => {
  const n = parseInt(v || "", 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};

const limits = () => ({
  pair: { max: int(process.env.LOGIN_MAX_FAILURES_PER_IP, 10), windowMs: int(process.env.LOGIN_LOCK_WINDOW_MINUTES, 15) * 60_000 },
  account: { max: int(process.env.LOGIN_MAX_FAILURES_PER_ACCOUNT, 30), windowMs: 60 * 60_000 },
});

function keys(email: string, ip: string) {
  const id = crypto.createHash("sha256").update(email.toLowerCase().trim()).digest("hex").slice(0, 32);
  return { pair: `login:pair:${id}:${ip}`, account: `login:acct:${id}` };
}

export async function checkLoginLock(email: string, ip: string): Promise<{ locked: boolean; retryAfter?: number }> {
  const k = keys(email, ip);
  const l = limits();
  const [pair, account] = await Promise.all([peekCounter(k.pair), peekCounter(k.account)]);
  const waits: number[] = [];
  if (pair.count >= l.pair.max) waits.push(pair.ttlMs);
  if (account.count >= l.account.max) waits.push(account.ttlMs);
  if (waits.length === 0) return { locked: false };
  return { locked: true, retryAfter: Math.max(1, Math.ceil(Math.max(...waits) / 1000)) };
}

export async function recordLoginFailure(email: string, ip: string): Promise<void> {
  const k = keys(email, ip);
  const l = limits();
  await Promise.all([incrementCounter(k.pair, l.pair.windowMs), incrementCounter(k.account, l.account.windowMs)]);
}

export async function clearLoginFailures(email: string, ip: string): Promise<void> {
  const k = keys(email, ip);
  await Promise.all([clearCounter(k.pair), clearCounter(k.account)]);
}
