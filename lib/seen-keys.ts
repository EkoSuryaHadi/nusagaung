import crypto from "crypto";

const SHARDS = 64;

/**
 * Remembers which keys were seen, for tables with many millions of rows. Keeps a 16-byte digest
 * instead of the key, spread over several sets because one Set holds at most 16.7 million items.
 */
export class SeenKeys {
  private readonly shards = Array.from({ length: SHARDS }, () => new Set<string>());

  /** Returns false when the key was added before. */
  add(key: string): boolean {
    const digest = crypto.createHash("md5").update(key).digest().toString("latin1");
    const shard = this.shards[digest.charCodeAt(0) % SHARDS];
    if (shard.has(digest)) return false;
    shard.add(digest);
    return true;
  }
}
