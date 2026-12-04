import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { resolveTestDatabaseUrl } from "./tests/setup/test-db-url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    globalSetup: ["tests/setup/db.ts"],
    fileParallelism: false,
    // Tests never touch the dev database: DATABASE_URL points at the test database.
    env: {
      DATABASE_URL: resolveTestDatabaseUrl(),
      ROOT_DOMAIN: "matjari.localhost:3000",
      SEED_ADMIN_EMAIL: "admin@matjari.localhost",
      SEED_ADMIN_PASSWORD: "change-me-please",
    },
  },
});
