/**
 * Tenant ownership of physical lakehouse tables. The bronze/silver/gold schemas are
 * shared by all tenants, so every read or write by table name must be checked here.
 */
import { prisma } from "@/lib/prisma";

const LAYERS = ["BRONZE", "SILVER", "GOLD"];

/** True only if the table is registered to the caller's tenant. */
export async function canReadTable(layer: string, tableName: string, tenantId?: number | null): Promise<boolean> {
  const upper = String(layer).toUpperCase();
  if (!tenantId || !LAYERS.includes(upper) || !tableName) return false;
  const row = await prisma.lakehouseTable.findFirst({
    where: { layer: upper, tableName, tenantId },
    select: { id: true },
  });
  return Boolean(row);
}

/** True if the table does not exist yet, is unclaimed, or belongs to the caller's tenant. */
export async function canWriteTable(layer: string, tableName: string, tenantId?: number | null): Promise<boolean> {
  const row = await prisma.lakehouseTable.findUnique({
    where: { layer_tableName: { layer: String(layer).toUpperCase(), tableName } },
    select: { tenantId: true },
  });
  return !row || !row.tenantId || row.tenantId === tenantId;
}

/** Returns `tableName`, or a tenant-suffixed variant if another tenant already owns it. */
export async function resolveTableName(layer: string, tableName: string, tenantId?: number | null): Promise<string> {
  if (await canWriteTable(layer, tableName, tenantId)) return tableName;
  return `${tableName}_t${tenantId ?? 0}`;
}

/**
 * Checks every lakehouse table a pipeline run touches.
 * Returns a description of the first disallowed reference, or null if all are allowed.
 */
export async function findForbiddenTable(
  steps: { type: string; config: unknown; outputLayer?: string | null; outputTable?: string | null }[],
  source: { layer: string; table: string } | null,
  tenantId?: number | null
): Promise<string | null> {
  if (source && !(await canReadTable(source.layer, source.table, tenantId))) {
    return `${source.layer}.${source.table}`;
  }

  // Tables produced earlier in the same pipeline may be read by later steps.
  const produced = new Set<string>();
  for (const step of steps) {
    let config: Record<string, any> = {};
    try {
      config = typeof step.config === "string" ? JSON.parse(step.config) : (step.config as any) || {};
    } catch {
      return `config of step ${step.type}`;
    }

    if (step.type === "JOIN") {
      const ref = String(config.joinSource || config.source || config.table || "");
      if (ref && !produced.has(ref.split(".").pop()!.toLowerCase())) {
        const [layer, table] = ref.includes(".") ? ref.split(/\.(.*)/) : ["", ref];
        const layers = layer ? [layer] : ["SILVER", "BRONZE"];
        const name = table.toLowerCase();
        const results = await Promise.all(layers.map((l) => canReadTable(l, name, tenantId)));
        if (!results.some(Boolean)) return ref;
      }
    }

    const outTable = step.outputTable || config.outputTable;
    if (outTable) {
      const outLayer = String(step.outputLayer || config.outputLayer || "SILVER");
      if (!(await canWriteTable(outLayer, String(outTable), tenantId))) return `${outLayer}.${outTable}`;
      produced.add(String(outTable).toLowerCase());
    }
  }
  return null;
}
