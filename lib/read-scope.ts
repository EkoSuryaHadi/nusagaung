/**
 * Read scoping: everyone in a tenant may read its pipelines, sources and dashboards.
 * Writes stay owner-only and must keep filtering on `userId`.
 */
type Reader = { userId: number; tenantId?: number | null };

/** Prisma `where` fragment for reads. Without a tenant, falls back to own rows only. */
export function readScope(session: Reader) {
  return session.tenantId ? { tenantId: session.tenantId } : { userId: session.userId };
}

/** Like `readScope`, but also keeps the owner's legacy rows that have no tenant. */
export function readScopeWithLegacy(session: Reader) {
  return session.tenantId
    ? { OR: [{ tenantId: session.tenantId }, { userId: session.userId, tenantId: null }] }
    : { userId: session.userId };
}

/** Connection settings that are safe to show to people who do not own the source. */
const PUBLIC_CONFIG_KEYS = ["originalName", "dbType", "schema", "table", "bronzeTable", "importedAt"];

/** Strips credentials and connection details from a source the reader does not own. */
export function redactSource<T extends { userId: number; config: string }>(source: T, readerId: number): T {
  if (source.userId === readerId) return source;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(source.config || "{}");
  } catch {
    // Unparseable config is withheld entirely.
  }
  const safe = Object.fromEntries(
    PUBLIC_CONFIG_KEYS.filter((k) => k in parsed).map((k) => [k, parsed[k]])
  );
  return { ...source, config: JSON.stringify(safe) };
}
