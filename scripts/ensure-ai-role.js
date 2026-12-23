// Creates/updates the SELECT-only role used by AI queries. Idempotent; runs on container start.
// Same grants as scripts/create-ai-readonly-role.sql. Needs DATABASE_URL and AI_DB_PASSWORD.
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { PrismaClient } = require("@prisma/client");

const ROLE = "gaung_ai_readonly";

async function main() {
  const password = process.env.AI_DB_PASSWORD;
  if (!password) return;
  // Role statements take no bind parameters, so restrict what can be interpolated.
  if (!/^[A-Za-z0-9_-]{16,}$/.test(password)) {
    throw new Error("AI_DB_PASSWORD minimal 16 karakter: huruf, angka, _ atau -");
  }

  const prisma = new PrismaClient();
  try {
    const [existing] = await prisma.$queryRawUnsafe("SELECT 1 FROM pg_roles WHERE rolname = $1", ROLE);
    const statements = [
      `${existing ? "ALTER" : "CREATE"} ROLE ${ROLE} LOGIN PASSWORD '${password}'`,
      `ALTER ROLE ${ROLE} SET default_transaction_read_only = on`,
      "CREATE SCHEMA IF NOT EXISTS bronze",
      "CREATE SCHEMA IF NOT EXISTS silver",
      "CREATE SCHEMA IF NOT EXISTS gold",
      `GRANT USAGE ON SCHEMA bronze, silver, gold TO ${ROLE}`,
      `GRANT SELECT ON ALL TABLES IN SCHEMA bronze, silver, gold TO ${ROLE}`,
      `ALTER DEFAULT PRIVILEGES IN SCHEMA bronze, silver, gold GRANT SELECT ON TABLES TO ${ROLE}`,
    ];
    for (const sql of statements) await prisma.$executeRawUnsafe(sql);
    console.log(`[Gaung] Role ${ROLE} siap.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  // Do not print the failing statement: it may contain the password.
  console.error("[Gaung] Gagal menyiapkan role AI:", err.meta?.code || err.code || err.message.split("\n")[0]);
  process.exit(1);
});
