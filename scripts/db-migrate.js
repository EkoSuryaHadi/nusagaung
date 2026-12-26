#!/usr/bin/env node
/**
 * Database migration entrypoint (container start & manual use).
 *
 *   node scripts/db-migrate.js
 *
 * - Waits for PostgreSQL.
 * - Fresh database                       -> `prisma migrate deploy`
 * - Already managed by Prisma Migrate    -> `prisma migrate deploy`
 * - Legacy database created by `db push` -> sync it with a NON-destructive `db push`
 *   (no --accept-data-loss: it aborts instead of dropping data), mark all migrations
 *   as applied, then `prisma migrate deploy`.
 *
 * Set SKIP_DB_MIGRATE=true to skip entirely.
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const BASELINE = "0_init";

/** Pure: decide what to do from the list of tables in the `public` schema. */
function detectState(tables) {
  const set = new Set(tables);
  if (set.has("_prisma_migrations")) return "managed";
  if (set.has("User") || set.has("Tenant")) return "legacy";
  return "fresh";
}

function listMigrations() {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

function prismaCli(args) {
  const bin = require.resolve("prisma/build/index.js");
  execFileSync(process.execPath, [bin, ...args], { stdio: "inherit", env: process.env });
}

async function waitForDb(prisma, retries = 30, delayMs = 2000) {
  for (let i = 1; i <= retries; i++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch (err) {
      if (i === retries) throw new Error(`Database unreachable after ${retries} attempts: ${err.message}`);
      console.log(`[migrate] Waiting for database... (${i}/${retries})`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  if (process.env.SKIP_DB_MIGRATE === "true") {
    console.log("[migrate] SKIP_DB_MIGRATE=true, skipping.");
    return;
  }

  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  let state;
  try {
    await waitForDb(prisma);
    const rows = await prisma.$queryRaw`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    state = detectState(rows.map((r) => r.table_name));
  } finally {
    await prisma.$disconnect();
  }

  console.log(`[migrate] Database state: ${state}`);

  if (state === "legacy") {
    console.log("[migrate] Legacy (db push) database detected. Syncing non-destructively, then baselining...");
    try {
      prismaCli(["db", "push", "--skip-generate"]);
    } catch {
      console.error(
        "[migrate] Non-destructive sync failed (it would drop data). Resolve the drift manually, then run:\n" +
          listMigrations().map((name) => `  npx prisma migrate resolve --applied ${name}\n`).join("") +
          "  npx prisma migrate deploy"
      );
      process.exit(1);
    }
    // The push created the current schema, so every migration so far is already in effect.
    for (const name of listMigrations()) prismaCli(["migrate", "resolve", "--applied", name]);
  }

  prismaCli(["migrate", "deploy"]);
  console.log("[migrate] Done.");
}

module.exports = { detectState, listMigrations, BASELINE };

if (require.main === module) {
  main().catch((err) => {
    console.error("[migrate] FAILED:", err.message);
    process.exit(1);
  });
}
