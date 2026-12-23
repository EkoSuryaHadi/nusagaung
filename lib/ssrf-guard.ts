/**
 * SSRF Guard for Outbound HTTP Fetchers (P0-4)
 *
 * Prevents Server-Side Request Forgery (SSRF) against loopback, link-local,
 * cloud metadata endpoints (169.254.169.254 / metadata.google.internal),
 * RFC1918 private networks, IPv6 private ranges, and internal Docker service hostnames.
 *
 * Set `ALLOW_PRIVATE_WEBHOOKS=true` to allow RFC1918/localhost webhooks for
 * self-hosted on-premise deployments. Cloud metadata endpoints (169.254.169.254 /
 * metadata.google.internal) and non-HTTP(S) protocols are ALWAYS blocked.
 */

import dns from "dns/promises";
import net from "net";

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

const ALWAYS_BLOCKED_HOSTS = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
  "169.254.170.2",
  "fd00:ec2::254",
]);

const PRIVATE_INTERNAL_HOSTS = new Set([
  "localhost",
  "postgres",
  "postgresql",
  "redis",
  "minio",
  "dagster",
  "metabase",
  "host.docker.internal",
  "gateway.docker.internal",
]);

function normalizeIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isCloudMetadataIp(ip: string): boolean {
  const lower = unmapIpv4(ip.toLowerCase().replace(/^\[|\]$/g, ""));
  return lower === "169.254.169.254" || lower === "169.254.170.2" || lower === "fd00:ec2::254";
}

/**
 * `new URL()` rewrites `::ffff:127.0.0.1` to the hex form `::ffff:7f00:1`;
 * turn IPv4-mapped addresses back into dotted IPv4 so the range checks apply.
 */
function unmapIpv4(ip: string): string {
  const hex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return ip.startsWith("::ffff:") && net.isIPv4(ip.slice(7)) ? ip.slice(7) : ip;
}

/**
 * Returns true if the given IPv4 or IPv6 address is loopback, private (RFC1918/ULA),
 * link-local, CGNAT, multicast, or reserved.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = unmapIpv4(rawIp.trim().toLowerCase().replace(/^\[|\]$/g, ""));

  if (net.isIPv4(ip)) {
    const octets = normalizeIpv4(ip);
    if (!octets) return true;
    const [a, b] = octets;

    // 0.0.0.0/8 ("this" network)
    if (a === 0) return true;
    // 10.0.0.0/8 (RFC1918)
    if (a === 10) return true;
    // 100.64.0.0/10 (CGNAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 127.0.0.0/8 (Loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (Link-Local / Cloud Metadata)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 (RFC1918)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16 (RFC1918)
    if (a === 192 && b === 168) return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
    if (a >= 224) return true;

    return false;
  }

  if (net.isIPv6(ip)) {
    // Unspecified & Loopback
    if (ip === "::" || ip === "::1") return true;
    // Unique Local Addresses (fc00::/7 -> fc.. or fd..)
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    // Link-local (fe80::/10 -> fe8., fe9., fea., feb.)
    if (/^fe[89ab]/i.test(ip)) return true;
    // Multicast (ff00::/8)
    if (ip.startsWith("ff")) return true;

    return false;
  }

  return false;
}

export interface AssertOutboundUrlOptions {
  /** Skip DNS lookup (useful in offline unit tests). Defaults to false. */
  skipDnsLookup?: boolean;
}

/**
 * Validates that a target URL is safe for server-side outbound HTTP requests.
 * Throws `SsrfBlockedError` if the URL violates SSRF policies.
 */
export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: AssertOutboundUrlOptions = {}
): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new SsrfBlockedError("Outbound URL tidak valid atau kosong.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfBlockedError("Format outbound URL tidak valid.");
  }

  // 1. Only HTTP and HTTPS are allowed
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(
      `Protokol "${parsed.protocol}" tidak diizinkan untuk outbound request. Gunakan http:// atau https://.`
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SsrfBlockedError("Hostname outbound URL kosong.");
  }

  // 2. Always block cloud metadata endpoints even if ALLOW_PRIVATE_WEBHOOKS=true
  if (ALWAYS_BLOCKED_HOSTS.has(hostname) || isCloudMetadataIp(hostname)) {
    throw new SsrfBlockedError(
      `Akses ke cloud metadata endpoint "${hostname}" diblokir demi keamanan.`
    );
  }

  const allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === "true";

  // 3. Block private/internal hostnames unless explicitly opted in
  if (!allowPrivate) {
    if (
      PRIVATE_INTERNAL_HOSTS.has(hostname) ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      throw new SsrfBlockedError(
        `Akses ke host internal/privat "${hostname}" diblokir (SSRF protection).`
      );
    }

    // 4. Direct IP literal check
    if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
      throw new SsrfBlockedError(
        `Akses ke alamat IP privat/loopback "${hostname}" diblokir (SSRF protection).`
      );
    }
  }

  // 5. DNS Resolution check (anti-DNS-rebinding)
  if (!options.skipDnsLookup && net.isIP(hostname) === 0) {
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      for (const entry of addresses) {
        if (isCloudMetadataIp(entry.address)) {
          throw new SsrfBlockedError(
            `Hostname "${hostname}" mengarah ke cloud metadata IP "${entry.address}" dan diblokir.`
          );
        }
        if (!allowPrivate && isPrivateOrReservedIp(entry.address)) {
          throw new SsrfBlockedError(
            `Hostname "${hostname}" mengarah ke IP privat "${entry.address}" dan diblokir (SSRF protection).`
          );
        }
      }
    } catch (err) {
      if (err instanceof SsrfBlockedError) throw err;
      // If DNS resolution fails, let fetch fail naturally or reject cleanly
      throw new SsrfBlockedError(
        `Gagal melakukan resolusi DNS untuk host "${hostname}".`
      );
    }
  }

  return parsed;
}

/**
 * Validates the host of a user-configured database connection (PostgreSQL, MySQL,
 * ClickHouse). Cloud metadata is always blocked. Loopback, private ranges and
 * internal service names are blocked in production unless `ALLOW_PRIVATE_DB_HOSTS=true`,
 * for on-premise installs whose source databases live on the private network.
 */
export async function assertSafeDbHost(rawHost: string): Promise<void> {
  const host = String(rawHost ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  // A bare hostname or IP only: "/", "@", "?" or "#" would rewrite the ClickHouse URL.
  if (!host || (net.isIP(host) === 0 && !/^[a-z0-9._-]+$/.test(host))) {
    throw new SsrfBlockedError("Host database tidak valid. Isi nama host atau alamat IP saja.");
  }

  const blockPrivate =
    process.env.NODE_ENV === "production" && process.env.ALLOW_PRIVATE_DB_HOSTS !== "true";
  const blocked = () =>
    new SsrfBlockedError(
      `Koneksi ke host internal/privat "${host}" diblokir. Set ALLOW_PRIVATE_DB_HOSTS=true bila database sumber memang berada di jaringan privat.`
    );
  const isMetadata = (value: string) => ALWAYS_BLOCKED_HOSTS.has(value) || isCloudMetadataIp(value);

  if (isMetadata(host)) {
    throw new SsrfBlockedError(`Akses ke cloud metadata endpoint "${host}" diblokir demi keamanan.`);
  }
  if (
    blockPrivate &&
    (PRIVATE_INTERNAL_HOSTS.has(host) || /\.(localhost|local|internal)$/.test(host))
  ) {
    throw blocked();
  }

  let addresses: string[] = [host];
  if (net.isIP(host) === 0) {
    try {
      addresses = (await dns.lookup(host, { all: true })).map((a) => a.address);
    } catch {
      return; // Unresolvable: the database driver reports the connection error.
    }
  }

  for (const address of addresses) {
    if (isMetadata(address)) {
      throw new SsrfBlockedError(`Host "${host}" mengarah ke cloud metadata dan diblokir.`);
    }
    if (blockPrivate && isPrivateOrReservedIp(address)) throw blocked();
  }
}
