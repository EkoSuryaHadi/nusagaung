/**
 * Redis Caching Layer untuk GaungNusa
 * Supports query result caching with automatic invalidation
 */

import { createClient } from 'redis';

type RedisClient = ReturnType<typeof createClient>;

const globalForRedis = globalThis as unknown as {
  redisClient: RedisClient | null;
  redisPromise: Promise<RedisClient> | null;
};

// Cache key prefixes
export const CACHE_PREFIXES = {
  LAKEHOUSE_QUERY: 'lakehouse:query',
  DASHBOARD_DATA: 'dashboard:data',
  SCHEMA: 'schema',
  USER_SESSION: 'session',
} as const;

// Default TTL values (in seconds)
export const DEFAULT_TTL = {
  LAKEHOUSE_QUERY: 300,      // 5 minutes
  DASHBOARD_DATA: 60,        // 1 minute
  SCHEMA: 3600,              // 1 hour
  USER_SESSION: 604800,      // 7 days
} as const;

export async function getRedisClient(): Promise<RedisClient> {
  if (globalForRedis.redisClient?.isOpen) {
    return globalForRedis.redisClient;
  }

  if (globalForRedis.redisPromise) {
    return globalForRedis.redisPromise;
  }

  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

  globalForRedis.redisPromise = createClient({
    url: redisUrl,
    socket: {
      connectTimeout: 1500,
      reconnectStrategy: (retries) => (retries > 2 ? false : Math.min(retries * 200, 1000)),
    },
  })
    .on('error', (err) => console.error('[Redis] Client error:', err))
    .connect()
    .then((client) => {
      console.log('[Redis] Connected successfully');
      globalForRedis.redisClient = client;
      return client;
    })
    .catch((err) => {
      globalForRedis.redisPromise = null;
      throw err;
    });

  return globalForRedis.redisPromise;
}

/**
 * Generate cache key with hash
 */
export function generateCacheKey(prefix: string, ...parts: string[]): string {
  return `${prefix}:${parts.join(':')}`;
}

/**
 * Get cached data
 */
export async function getCached<T>(key: string): Promise<T | null> {
  try {
    const client = await getRedisClient();
    const data = await client.get(key);
    if (!data) return null;
    return JSON.parse(data) as T;
  } catch (error) {
    console.error('[Redis] Get error:', error);
    return null;
  }
}

/**
 * Set cached data with TTL
 */
export async function setCached<T>(
  key: string,
  data: T,
  ttlSeconds: number = DEFAULT_TTL.LAKEHOUSE_QUERY
): Promise<boolean> {
  try {
    const client = await getRedisClient();
    await client.setEx(key, ttlSeconds, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error('[Redis] Set error:', error);
    return false;
  }
}

/**
 * Delete cached data
 */
export async function deleteCached(key: string): Promise<boolean> {
  try {
    const client = await getRedisClient();
    await client.del(key);
    return true;
  } catch (error) {
    console.error('[Redis] Delete error:', error);
    return false;
  }
}

/**
 * Delete cached data by pattern using non-blocking Redis SCAN (never KEYS).
 */
export async function deleteCachedPattern(pattern: string): Promise<number> {
  try {
    const client = await getRedisClient();
    let deletedCount = 0;
    const batch: string[] = [];

    for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      if (Array.isArray(key)) {
        batch.push(...key);
      } else if (typeof key === 'string') {
        batch.push(key);
      }
      if (batch.length >= 100) {
        await client.del(batch.splice(0, batch.length));
        deletedCount += 100;
      }
    }

    if (batch.length > 0) {
      await client.del(batch);
      deletedCount += batch.length;
    }

    return deletedCount;
  } catch (error) {
    console.error('[Redis] Delete pattern error:', error);
    return 0;
  }
}

/**
 * Cache wrapper for query functions
 */
export async function withCache<T>(
  key: string,
  ttlSeconds: number,
  queryFn: () => Promise<T>
): Promise<T> {
  // Try to get from cache
  const cached = await getCached<T>(key);
  if (cached !== null) {
    return cached;
  }

  // Execute query and cache result
  const result = await queryFn();
  await setCached(key, result, ttlSeconds);
  return result;
}

/**
 * Invalidate lakehouse cache for a specific layer/table
 */
export async function invalidateLakehouseCache(layer?: string, table?: string): Promise<void> {
  const pattern = table
    ? `${CACHE_PREFIXES.LAKEHOUSE_QUERY}:${layer || '*'}:${table}:*`
    : `${CACHE_PREFIXES.LAKEHOUSE_QUERY}:${layer || '*'}:*`;

  const deleted = await deleteCachedPattern(pattern);
  console.log(`[Redis] Invalidated ${deleted} cache keys for pattern: ${pattern}`);
}

/**
 * Invalidate dashboard cache
 */
export async function invalidateDashboardCache(dashboardId?: number): Promise<void> {
  const pattern = dashboardId
    ? `${CACHE_PREFIXES.DASHBOARD_DATA}:${dashboardId}:*`
    : `${CACHE_PREFIXES.DASHBOARD_DATA}:*`;

  const deleted = await deleteCachedPattern(pattern);
  console.log(`[Redis] Invalidated ${deleted} dashboard cache keys`);
}
