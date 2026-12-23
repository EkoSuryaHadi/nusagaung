/**
 * Executes AI-generated / user-supplied SELECT statements with database-level limits.
 *
 * `validateSafeLakehouseSelect` stays the first gate; this is the second one, enforced by
 * PostgreSQL itself:
 *  - the statement runs in a READ ONLY transaction with a statement timeout;
 *  - it runs as the SELECT-only role in `AI_DATABASE_URL`, which is mandatory in production
 *    (development falls back to the app role). See scripts/create-ai-readonly-role.sql.
 */

import { PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";

const STATEMENT_TIMEOUT_MS = 15_000;

const globalForAi = globalThis as unknown as { aiPrisma?: PrismaClient };

function getQueryClient(): PrismaClient {
  const url = process.env.AI_DATABASE_URL;
  if (!url) {
    // The app role can read users and credentials; never run AI SQL with it in production.
    if (process.env.NODE_ENV === "production") {
      throw new Error("AI_DATABASE_URL belum diatur. Hubungi admin.");
    }
    return prisma;
  }
  globalForAi.aiPrisma ??= new PrismaClient({ datasources: { db: { url } } });
  return globalForAi.aiPrisma;
}

export async function runReadOnlyQuery<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const client = getQueryClient();
  const results = await client.$transaction([
    client.$executeRawUnsafe("SET TRANSACTION READ ONLY"),
    client.$executeRawUnsafe(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`),
    client.$queryRawUnsafe<T[]>(sql),
  ]);
  return results[2] as T[];
}
