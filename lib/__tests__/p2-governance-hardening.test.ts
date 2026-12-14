import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { applyRoleMasking, shouldMaskForRole } from "../masking";

describe("P2-1: Role-Based PII Masking", () => {
  const sampleRows = [
    {
      id: 1,
      nama: "Budi Santoso",
      email: "budi.santoso@gaungnusa.id",
      phone: "081234567890",
      nik: "3171012345678901",
      rekening: "4111-2222-3333-4444",
      revenue: 5000000,
    },
  ];

  it("returns unmasked rows for ADMIN by default, and masks when forceMask=true", () => {
    expect(shouldMaskForRole("ADMIN")).toBe(false);
    expect(shouldMaskForRole("ADMIN", true)).toBe(true);

    const adminView = applyRoleMasking(sampleRows, "ADMIN");
    expect(adminView.piiMasked).toBe(false);
    expect(adminView.rows[0].email).toBe("budi.santoso@gaungnusa.id");
    expect(adminView.rows[0].nik).toBe("3171012345678901");

    const adminPreviewMasked = applyRoleMasking(sampleRows, "ADMIN", true);
    expect(adminPreviewMasked.piiMasked).toBe(true);
    expect(adminPreviewMasked.rows[0].nik).toMatch(/^3171\*+$/);
  });

  it("masks EMAIL, PHONE, NIK, and CARD columns for ANALYST, VIEWER, and public roles", () => {
    for (const role of ["ANALYST", "VIEWER", undefined, null]) {
      const res = applyRoleMasking(sampleRows, role);
      expect(res.piiMasked).toBe(true);
      expect(res.rows[0].email).not.toBe("budi.santoso@gaungnusa.id");
      expect(res.rows[0].email).toContain("@gaungnusa.id");
      expect(res.rows[0].phone).toMatch(/^0812\*+7890$/);
      expect(res.rows[0].nik).toMatch(/^3171\*+$/);
      expect(res.rows[0].rekening).toBe("4111-****-****-4444");
      // Non-PII columns remain untouched
      expect(res.rows[0].nama).toBe("Budi Santoso");
      expect(res.rows[0].revenue).toBe(5000000);
    }
  });
});

describe("P2-2 & P2-3: Redis SCAN & Production Container Hardening Audit", () => {
  const rootDir = process.cwd();

  it("uses non-blocking scanIterator instead of blocking KEYS in lib/cache.ts", () => {
    const cacheSrc = fs.readFileSync(path.join(rootDir, "lib", "cache.ts"), "utf-8");
    expect(cacheSrc).toContain("scanIterator");
    expect(cacheSrc).not.toMatch(/client\.keys\(/);
  });

  it("does not run destructive prisma db push --accept-data-loss in docker-entrypoint.sh", () => {
    const entrypointSrc = fs.readFileSync(path.join(rootDir, "docker-entrypoint.sh"), "utf-8");
    expect(entrypointSrc).not.toContain("--accept-data-loss");
    expect(entrypointSrc).toContain("prisma migrate deploy");
  });

  it("binds internal DB/Redis/Prometheus ports to 127.0.0.1 and exposes WS port 3008", () => {
    const composeSrc = fs.readFileSync(path.join(rootDir, "docker-compose.yml"), "utf-8");
    expect(composeSrc).toContain('127.0.0.1:${POSTGRES_PORT:-5433}:5432');
    expect(composeSrc).toContain('127.0.0.1:${REDIS_PORT:-6379}:6379');
    expect(composeSrc).toContain('127.0.0.1:${PROMETHEUS_PORT:-9090}:9090');
    expect(composeSrc).toContain('${WS_PORT:-3008}:3008');
  });
});
