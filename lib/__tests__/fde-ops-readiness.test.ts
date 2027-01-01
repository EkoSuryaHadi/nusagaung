// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

describe("FDE operational templates and VPS rollback readiness", () => {
  it("provides RECON, EVALS, and ROLLOUT templates adapted for GaungNusa", () => {
    const readme = read("docs/fde/README.md");
    expect(readme).toContain("RECON_TEMPLATE.md");
    expect(readme).toContain("EVALS_TEMPLATE.md");
    expect(readme).toContain("ROLLOUT_TEMPLATE.md");

    const recon = read("docs/fde/RECON_TEMPLATE.md");
    expect(recon).toContain("Ontologi Aset");
    expect(recon).toContain("Cumulative Counter vs Delta Usage");
    expect(recon).toContain("Right-Censored Events");

    const evals = read("docs/fde/EVALS_TEMPLATE.md");
    expect(evals).toContain("Golden Task Set");
    expect(evals).toContain("20");
    expect(evals).toContain("sql_ast_guard");
    expect(evals).toContain("Checksum Rubrik");

    const rollout = read("docs/fde/ROLLOUT_TEMPLATE.md");
    expect(rollout).toContain("AI_ENABLE_VIZ");
    expect(rollout).toContain("AI_ENABLE_ANALYST");
    expect(rollout).toContain("AI_ENABLE_AGENT");
    expect(rollout).toContain("SCHEDULER_ENABLED");
    expect(rollout).toContain("./scripts/vps-rollback.sh");
  });

  it("provides a valid LF-only VPS rollback script and snapshot support in deploy.sh", () => {
    const rollback = read("scripts/vps-rollback.sh");
    expect(rollback.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    expect(rollback).not.toContain("\r");
    expect(rollback).toContain("gaung_app:previous");
    expect(rollback).toContain("gaung_app:latest");
    expect(rollback).toContain("/api/health");
    expect(rollback).toContain(".previous_deploy_sha");

    const deploy = read("deploy.sh");
    expect(deploy.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    expect(deploy).not.toContain("\r");
    expect(deploy).toContain("gaung_app:previous");
    expect(deploy).toContain("./scripts/vps-rollback.sh");
    expect(deploy).toContain("ContainerConfig");
  });
});
