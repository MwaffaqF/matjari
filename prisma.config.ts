import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
  // Migrations (and other CLI commands) use the direct, unpooled connection when DIRECT_URL is set
  // (Neon: the host without `-pooler`). The app itself always connects with DATABASE_URL (pooled)
  // through the pg adapter in server/db/client.ts.
  datasource: {
    url: process.env.DIRECT_URL?.trim() || env("DATABASE_URL"),
  },
});
