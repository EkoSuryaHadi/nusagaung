// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");

describe("deployment secrets hygiene", () => {
  const compose = read("docker-compose.yml");

  it("docker-compose has no known-default secret fallbacks", () => {
    for (const bad of [
      ":-gaung123",
      ":-minioadmin",
      "super-secret-key-32-characters-minimum-length",
      "GRAFANA_ADMIN_PASSWORD:-admin",
    ]) {
      expect(compose, bad).not.toContain(bad);
    }
  });

  it("docker-compose requires secrets from the environment", () => {
    for (const v of [
      "POSTGRES_PASSWORD",
      "MINIO_ACCESS_KEY",
      "MINIO_SECRET_KEY",
      "SESSION_SECRET",
      "GRAFANA_ADMIN_PASSWORD",
    ]) {
      expect(compose, v).toMatch(new RegExp("\\$\\{" + v + ":\\?"));
    }
  });

  it("internal services are bound to loopback only", () => {
    const mappings = [...compose.matchAll(/^\s*-\s*"([^"]*\$\{[A-Z_]*PORT[^"]*:\d+)"/gm)].map((m) => m[1]);
    const internal = mappings.filter((m) =>
      /(POSTGRES|REDIS|PROMETHEUS|GRAFANA|MINIO|MINIO_CONSOLE|DAGSTER)_PORT/.test(m)
    );
    expect(internal.length).toBeGreaterThanOrEqual(7);
    for (const m of internal) expect(m.startsWith("127.0.0.1:"), m).toBe(true);
  });

  it("seed no longer hardcodes the admin password", () => {
    expect(read("prisma/seed.js")).not.toContain("admin123");
  });

  it("deploy.sh and README do not advertise default credentials", () => {
    for (const f of ["deploy.sh", "README.md", "docs/deployment_guide.md"]) {
      const text = read(f);
      expect(text, f).not.toContain("admin123");
      expect(text, f).not.toContain("gaung123");
      expect(text, f).not.toMatch(/minioadmin \/ minioadmin|`minioadmin`/);
    }
  });
});
