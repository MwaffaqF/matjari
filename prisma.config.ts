import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
  // Migrations (and other CLI commands) use the direct, unpooled connection when DIRECT_URL is set
  // (Neon: the host without `-pooler`). The app itself always connects with DATABASE_URL (pooled)
  // through the pg adapter in server/db/client.ts.
  // `prisma generate` (run on install) needs no database: Vercel preview builds have no database
  // settings, so an unreachable .invalid placeholder keeps install working there. Commands that do
  // connect (migrate, seed) fail loudly against it instead of touching any real database.
  datasource: {
    url: process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim() || "postgresql://unset:unset@db.unset.invalid:5432/unset",
  },
});
