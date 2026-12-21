import crypto from "crypto";

export interface IngestKeyEntry {
  key: string;
  tenantId: number;
}

const MIN_KEY_LENGTH = 16;
let warnedLegacy = false;

/**
 * Parses machine ingest keys bound to a tenant.
 *
 *   STREAM_INGEST_KEYS="<key1>:<tenantId>,<key2>:<tenantId>"
 *
 * Legacy single-key setup is still honoured, but only when it is explicitly bound:
 *
 *   STREAM_INGEST_KEY=<key>  +  STREAM_INGEST_KEY_TENANT_ID=<tenantId>
 *
 * An unbound legacy key is ignored (fail closed): its events would belong to no tenant.
 */
export function parseIngestKeys(env: NodeJS.ProcessEnv = process.env): IngestKeyEntry[] {
  const entries: IngestKeyEntry[] = [];

  for (const raw of (env.STREAM_INGEST_KEYS || "").split(",")) {
    const item = raw.trim();
    if (!item) continue;
    const idx = item.lastIndexOf(":");
    const key = idx === -1 ? "" : item.slice(0, idx).trim();
    const tenantId = idx === -1 ? NaN : Number(item.slice(idx + 1).trim());
    if (key.length < MIN_KEY_LENGTH || !Number.isInteger(tenantId) || tenantId <= 0) {
      console.warn("[StreamIngest] Ignoring invalid STREAM_INGEST_KEYS entry (need '<key>:<tenantId>', key >= 16 chars).");
      continue;
    }
    entries.push({ key, tenantId });
  }

  const legacyKey = env.STREAM_INGEST_KEY;
  if (legacyKey) {
    const tenantId = Number(env.STREAM_INGEST_KEY_TENANT_ID);
    if (legacyKey.length >= MIN_KEY_LENGTH && Number.isInteger(tenantId) && tenantId > 0) {
      entries.push({ key: legacyKey, tenantId });
    } else if (!warnedLegacy) {
      warnedLegacy = true;
      console.warn(
        "[StreamIngest] STREAM_INGEST_KEY is ignored: bind it with STREAM_INGEST_KEY_TENANT_ID (or use STREAM_INGEST_KEYS) and use >= 16 chars."
      );
    }
  }

  return entries;
}

const sha256 = (v: string) => crypto.createHash("sha256").update(v, "utf8").digest();

/**
 * Constant-time lookup: every configured key is compared (no early exit, equal-length digests),
 * so neither key length nor position leaks through timing.
 */
export function resolveIngestKey(
  provided: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): { tenantId: number } | null {
  if (!provided) return null;
  const providedHash = sha256(provided);
  let match: IngestKeyEntry | null = null;
  for (const entry of parseIngestKeys(env)) {
    if (crypto.timingSafeEqual(providedHash, sha256(entry.key)) && !match) match = entry;
  }
  return match ? { tenantId: match.tenantId } : null;
}
