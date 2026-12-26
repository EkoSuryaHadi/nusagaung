import { invalidateLakehouseCache } from "@/lib/cache";

/**
 * Call after a lakehouse table was replaced or changed, once the change is committed. Brings
 * everything that depends on the table up to date. Never throws: the data itself is already safe.
 */
export async function tablePublished(layer: string, table: string, tenantId?: number | null): Promise<void> {
  if (process.env.REDIS_URL) {
    await invalidateLakehouseCache(layer.toLowerCase(), table).catch(() => {});
  }
  if (tenantId) {
    try {
      const { refreshBiViews } = await import("@/lib/bi-access");
      await refreshBiViews(tenantId);
    } catch (err) {
      console.warn("[BI] Could not refresh the BI views:", err);
    }
  }
  try {
    const { publishToLake } = await import("@/lib/lake");
    await publishToLake(layer, table);
  } catch (err) {
    console.warn(`[LAKE] Could not publish ${layer}.${table}:`, err);
  }
}
