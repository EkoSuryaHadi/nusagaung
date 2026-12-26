import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["duckdb", "libpg-query"],
  experimental: {
    // proxy.ts makes Next.js buffer request bodies, and anything past this limit (10 MB unless
    // set) is cut off, which would silently truncate uploaded files.
    proxyClientMaxBodySize: (process.env.MAX_UPLOAD_SIZE || "1gb") as `${number}gb`,
  },
};

export default nextConfig;

