import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/server/env";

const globalForPrisma = globalThis as unknown as { unscopedDb?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

/** Unscoped client. Only for platform-admin and cross-store paths (auth, slug lookup, request approval). */
export const unscopedDb: PrismaClient = globalForPrisma.unscopedDb ?? createClient();

if (env.NODE_ENV !== "production") globalForPrisma.unscopedDb = unscopedDb;
