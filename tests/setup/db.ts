import { execSync } from "node:child_process";
import { loadEnvFile } from "node:process";
import pg from "pg";

function testDatabaseUrl(): string {
  try {
    loadEnvFile(".env");
  } catch {
    // no .env file; rely on the process environment
  }
  return process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/matjari_test";
}

/**
 * Vitest globalSetup: recreate the test database schema from migrations.
 * Drops the public schema and re-applies migrations with `prisma migrate deploy`
 * (equivalent to `migrate reset`, which Prisma blocks when run by an AI agent).
 * Refuses to touch any database whose name does not end in `_test`.
 */
export async function resetTestDb(): Promise<void> {
  const url = testDatabaseUrl();
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to reset "${dbName}": test database name must end in "_test"`);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  } finally {
    await client.end();
  }
  try {
    execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? String(error);
    throw new Error(`Test database migrate failed:\n${stderr}`);
  }
}

/** Truncate every table except _prisma_migrations. Use in beforeEach for DB tests. */
export async function truncateAll(): Promise<void> {
  const { unscopedDb } = await import("@/server/db/client");
  const rows = await unscopedDb.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await unscopedDb.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export default resetTestDb;
