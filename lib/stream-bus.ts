export type StreamSubscriber = (data: any) => void;

export interface StreamTelemetry {
  eventsPerSecond: number;
  activeSubscribers: number;
  uptimeSeconds: number;
  totalBroadcasted: number;
  channelStats: Record<string, number>;
}

// Global state across HMR / module reloads
const globalForBus = globalThis as unknown as {
  subscribers: Map<string, Set<StreamSubscriber>>;
  eventTimestamps: number[];
  startTime: number;
  totalBroadcasted: number;
  channelStats: Record<string, number>;
};

if (!globalForBus.subscribers) {
  globalForBus.subscribers = new Map<string, Set<StreamSubscriber>>();
}
if (!globalForBus.eventTimestamps) {
  globalForBus.eventTimestamps = [];
}
if (!globalForBus.startTime) {
  globalForBus.startTime = Date.now();
}
if (globalForBus.totalBroadcasted === undefined) {
  globalForBus.totalBroadcasted = 0;
}
if (!globalForBus.channelStats) {
  globalForBus.channelStats = {};
}

/**
 * Tenant isolation for fan-out. Events tagged with a `tenantId` are delivered only to
 * subscribers of that tenant; untagged events are system-wide (e.g. key-based ingest).
 */
export function isVisibleToTenant(data: unknown, tenantId: number | undefined): boolean {
  if (!data || typeof data !== "object") return true;
  const tagged = (data as { tenantId?: unknown }).tenantId;
  if (tagged === undefined || tagged === null) return true;
  return typeof tenantId === "number" && tagged === tenantId;
}

/** Overwrite any client-supplied tenantId so a client can only publish into its own tenant. */
export function tagWithTenant<T>(data: T, tenantId: number | undefined): T {
  const base = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : { value: data };
  return { ...base, tenantId } as T;
}

/**
 * Register a callback for a specific channel
 * Returns an unsubscribe function
 */
export function registerStreamSubscriber(
  channel: string,
  callback: StreamSubscriber
): () => void {
  if (!globalForBus.subscribers.has(channel)) {
    globalForBus.subscribers.set(channel, new Set());
  }

  const channelSubscribers = globalForBus.subscribers.get(channel)!;
  channelSubscribers.add(callback);

  return () => {
    channelSubscribers.delete(callback);
    if (channelSubscribers.size === 0) {
      globalForBus.subscribers.delete(channel);
    }
  };
}

/**
 * Broadcast an event payload to all subscribers on the given channel
 */
export function broadcastStreamEvent(channel: string, data: any): void {
  const now = Date.now();
  globalForBus.totalBroadcasted++;
  globalForBus.eventTimestamps.push(now);

  // Prune timestamps older than 5 seconds for EPS calculation
  const fiveSecondsAgo = now - 5000;
  globalForBus.eventTimestamps = globalForBus.eventTimestamps.filter((t) => t > fiveSecondsAgo);

  // Track per-channel count
  globalForBus.channelStats[channel] = (globalForBus.channelStats[channel] || 0) + 1;

  const channelSubscribers = globalForBus.subscribers.get(channel);
  if (channelSubscribers && channelSubscribers.size > 0) {
    for (const sub of channelSubscribers) {
      try {
        sub(data);
      } catch (err) {
        console.error(`[StreamBus] Error in subscriber for channel ${channel}:`, err);
      }
    }
  }

  // Also notify wildcard '*' subscribers if any
  const wildcardSubscribers = globalForBus.subscribers.get("*");
  if (wildcardSubscribers && wildcardSubscribers.size > 0) {
    for (const sub of wildcardSubscribers) {
      try {
        sub({ channel, data });
      } catch (err) {
        console.error("[StreamBus] Error in wildcard subscriber:", err);
      }
    }
  }
}

/**
 * Compute real-time telemetry metrics
 */
export function getStreamTelemetry(): StreamTelemetry {
  const now = Date.now();
  const oneSecondAgo = now - 1000;
  const eventsInLastSecond = globalForBus.eventTimestamps.filter((t) => t >= oneSecondAgo).length;

  let totalActiveSubs = 0;
  for (const set of globalForBus.subscribers.values()) {
    totalActiveSubs += set.size;
  }

  const uptimeSeconds = Math.max(1, Math.round((now - globalForBus.startTime) / 1000));

  return {
    eventsPerSecond: eventsInLastSecond,
    activeSubscribers: totalActiveSubs,
    uptimeSeconds,
    totalBroadcasted: globalForBus.totalBroadcasted,
    channelStats: { ...globalForBus.channelStats },
  };
}

/**
 * Reset all bus subscriptions and statistics (for testing)
 */
export function resetStreamBus(): void {
  globalForBus.subscribers.clear();
  globalForBus.eventTimestamps = [];
  globalForBus.totalBroadcasted = 0;
  globalForBus.channelStats = {};
}
