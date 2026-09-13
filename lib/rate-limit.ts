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
