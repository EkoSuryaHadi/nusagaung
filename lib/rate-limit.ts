/**
 * Rate Limiting untuk API endpoints
 * In-memory implementation untuk single instance, dapat di-upgrade ke Redis untuk multi-instance
 */

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

// In-memory store
const rateLimitStore = new Map<string, RateLimitEntry>();

// Cleanup expired entries setiap 5 menit
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now > entry.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

export interface RateLimitConfig {
  windowMs: number;      // Time window in milliseconds
  maxRequests: number;   // Max requests per window
  keyGenerator?: (identifier: string, path: string) => string;
}

// Default configurations per endpoint type
export const RATE_LIMIT_CONFIGS = {
  // Auth endpoints - stricter limits
  auth: {
    windowMs: 60 * 1000,    // 1 minute
    maxRequests: 5,
  },
  // File upload - moderate limits
  upload: {
    windowMs: 60 * 1000,    // 1 minute
    maxRequests: 10,
  },
  // Query/Data operations - higher limits
  query: {
    windowMs: 60 * 1000,    // 1 minute
    maxRequests: 60,
  },
  // Default for other endpoints
  default: {
    windowMs: 60 * 1000,    // 1 minute
    maxRequests: 100,
  },
} as const;

/**
 * Get rate limit config based on path
 */
export function getRateLimitConfig(path: string): RateLimitConfig {
  if (path.includes('/auth/login') || path.includes('/auth/register')) {
    return RATE_LIMIT_CONFIGS.auth;
  }
  if (path.includes('/sources') && path.includes('upload')) {
    return RATE_LIMIT_CONFIGS.upload;
  }
  if (path.includes('/lakehouse') || path.includes('/pipelines') || path.includes('/dashboards')) {
    return RATE_LIMIT_CONFIGS.query;
  }
  return RATE_LIMIT_CONFIGS.default;
}

/**
 * Check rate limit for a request
 * Returns { allowed: boolean, remaining: number, resetTime: number }
 */
export function checkRateLimit(
  identifier: string,
  path: string,
  config?: RateLimitConfig
): { allowed: boolean; remaining: number; resetTime: number; retryAfter?: number } {
  const limitConfig = config || getRateLimitConfig(path);
  const key = `${identifier}:${path}`;
  const now = Date.now();
  
  const entry = rateLimitStore.get(key);
  
  // If no entry or window expired, create new entry
  if (!entry || now > entry.resetTime) {
    const newEntry: RateLimitEntry = {
      count: 1,
      resetTime: now + limitConfig.windowMs,
    };
    rateLimitStore.set(key, newEntry);
    
    return {
      allowed: true,
      remaining: limitConfig.maxRequests - 1,
      resetTime: newEntry.resetTime,
    };
  }
  
  // Check if limit exceeded
  if (entry.count >= limitConfig.maxRequests) {
    const retryAfter = Math.ceil((entry.resetTime - now) / 1000);
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.resetTime,
      retryAfter,
    };
  }
  
  // Increment count
  entry.count++;
  rateLimitStore.set(key, entry);
  
  return {
    allowed: true,
    remaining: limitConfig.maxRequests - entry.count,
    resetTime: entry.resetTime,
  };
}

// ── Distributed (Redis) limiter ──────────────────────────────────────────

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  retryAfter?: number;
}

/** Minimal Redis surface we need (node-redis v4 compatible; injectable for tests). */
export interface RateLimitRedis {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

// Atomic fixed-window counter: INCR, arm the TTL on first hit, return [count, pttl_ms].
const WINDOW_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {c, ttl}
`;

const REDIS_BACKOFF_MS = 10_000;
let redisDownUntil = 0;
let redisOverride: RateLimitRedis | null | undefined; // undefined = use real client

/** Clears the in-memory limiter state (tests / admin tooling). */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
  counterStore.clear();
}

/** Test hook: inject a fake client (or null to force the in-memory path). */
export function __setRateLimitRedisForTests(client: RateLimitRedis | null | undefined): void {
  redisOverride = client;
  redisDownUntil = 0;
}

async function getRateLimitRedis(): Promise<RateLimitRedis | null> {
  if (Date.now() < redisDownUntil) return null; // circuit open after a recent failure
  if (redisOverride !== undefined) return redisOverride;
  if (!process.env.REDIS_URL || process.env.NODE_ENV === "test") return null;
  const { getRedisClient } = await import("./cache");
  return (await getRedisClient()) as unknown as RateLimitRedis;
}

/**
 * Collapse a request path into a stable limiter bucket so that /api/pipelines/1 and
 * /api/pipelines/2 share one budget (per-path keys let a client multiply its quota).
 */
export function getRateLimitBucket(path: string): string {
  if (path.includes('/auth/login') || path.includes('/auth/register')) return 'auth';
  if (path.includes('/auth/')) return 'auth-other';
  if (path.includes('/sources') && path.includes('upload')) return 'upload';
  if (path.includes('/lakehouse') || path.includes('/pipelines') || path.includes('/dashboards')) return 'query';
  return 'default';
}

// ── Failure counters (e.g. failed logins) ────────────────────────────────

const PEEK_SCRIPT = `
local c = redis.call('GET', KEYS[1])
if not c then return {0, 0} end
return {tonumber(c), redis.call('PTTL', KEYS[1])}
`;

interface CounterEntry {
  count: number;
  expiresAt: number;
}
const counterStore = new Map<string, CounterEntry>();

export interface CounterState {
  count: number;
  ttlMs: number;
}

/** Atomically increments a windowed counter (Redis, falling back to memory). */
export async function incrementCounter(key: string, windowMs: number): Promise<CounterState> {
  try {
    const redis = await getRateLimitRedis();
    if (redis) {
      const reply = (await redis.eval(WINDOW_SCRIPT, { keys: [`ctr:${key}`], arguments: [String(windowMs)] })) as [number, number];
      return { count: Number(reply[0]), ttlMs: Math.max(0, Number(reply[1])) };
    }
  } catch (err) {
    redisDownUntil = Date.now() + REDIS_BACKOFF_MS;
    console.warn('[RateLimit] Redis unavailable for counter, using memory:', (err as Error)?.message);
  }
  const now = Date.now();
  let e = counterStore.get(key);
  if (!e || e.expiresAt <= now) e = { count: 0, expiresAt: now + windowMs };
  e.count++;
  counterStore.set(key, e);
  return { count: e.count, ttlMs: e.expiresAt - now };
}

/** Reads a counter without changing it. */
export async function peekCounter(key: string): Promise<CounterState> {
  try {
    const redis = await getRateLimitRedis();
    if (redis) {
      const reply = (await redis.eval(PEEK_SCRIPT, { keys: [`ctr:${key}`], arguments: [] })) as [number, number];
      return { count: Number(reply[0]), ttlMs: Math.max(0, Number(reply[1])) };
    }
  } catch (err) {
    redisDownUntil = Date.now() + REDIS_BACKOFF_MS;
    console.warn('[RateLimit] Redis unavailable for counter, using memory:', (err as Error)?.message);
  }
  const e = counterStore.get(key);
  if (!e || e.expiresAt <= Date.now()) return { count: 0, ttlMs: 0 };
  return { count: e.count, ttlMs: e.expiresAt - Date.now() };
}

export async function clearCounter(key: string): Promise<void> {
  counterStore.delete(key);
  try {
    const redis = await getRateLimitRedis();
    if (redis) await redis.eval(`return redis.call('DEL', KEYS[1])`, { keys: [`ctr:${key}`], arguments: [] });
  } catch (err) {
    redisDownUntil = Date.now() + REDIS_BACKOFF_MS;
  }
}

/**
 * Rate limit shared across all app instances via Redis. Degrades to the in-memory limiter
 * (per instance) when Redis is unavailable, and backs off for 10s to avoid per-request latency.
 */
export async function checkRateLimitAsync(
  identifier: string,
  path: string,
  config?: RateLimitConfig,
  bucket?: string
): Promise<RateLimitResult> {
  const limit = config || getRateLimitConfig(path);
  const bucketName = bucket || (config ? `custom:${path}` : getRateLimitBucket(path));

  try {
    const redis = await getRateLimitRedis();
    if (redis) {
      const now = Date.now();
      const reply = (await redis.eval(WINDOW_SCRIPT, {
        keys: [`rl:${bucketName}:${identifier}`],
        arguments: [String(limit.windowMs)],
      })) as [number, number];
      const count = Number(reply[0]);
      const ttl = Math.max(0, Number(reply[1]));
      const resetTime = now + ttl;
      if (count > limit.maxRequests) {
        return { allowed: false, remaining: 0, resetTime, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
      }
      return { allowed: true, remaining: limit.maxRequests - count, resetTime };
    }
  } catch (err) {
    redisDownUntil = Date.now() + REDIS_BACKOFF_MS;
    console.warn(`[RateLimit] Redis unavailable, using in-memory limiter for ${REDIS_BACKOFF_MS / 1000}s:`, (err as Error)?.message);
  }

  return checkRateLimit(identifier, `bucket:${bucketName}`, limit);
}

/**
 * Client IP for unauthenticated traffic. Takes the entry the *trusted proxy* appended
 * (counting TRUSTED_PROXY_HOPS from the right, default 1), because the left-most
 * X-Forwarded-For entries are client-controlled.
 */
export function getClientIp(forwardedFor?: string | null, realIp?: string | null): string {
  const hops = Math.max(1, parseInt(process.env.TRUSTED_PROXY_HOPS || '1', 10) || 1);
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[Math.max(0, parts.length - hops)];
  }
  return realIp?.trim() || 'unknown';
}

/**
 * Get client identifier (IP or user ID)
 * Priority: User ID > X-Forwarded-For > X-Real-IP > fallback
 */
export function getClientIdentifier(
  userId?: number,
  forwardedFor?: string | null,
  realIp?: string | null
): string {
  if (userId) {
    return `user:${userId}`;
  }
  if (forwardedFor) {
    return `ip:${forwardedFor.split(',')[0].trim()}`;
  }
  if (realIp) {
    return `ip:${realIp}`;
  }
  return 'anonymous';
}

/**
 * Create rate limit headers for response
 */
export function createRateLimitHeaders(
  remaining: number,
  resetTime: number,
  retryAfter?: number
): Headers {
  const headers = new Headers();
  headers.set('X-RateLimit-Remaining', remaining.toString());
  headers.set('X-RateLimit-Reset', Math.ceil(resetTime / 1000).toString());
  if (retryAfter !== undefined) {
    headers.set('Retry-After', retryAfter.toString());
  }
  return headers;
}
