import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { resolveTestDatabaseUrl } from "./tests/setup/test-db-url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      // `server-only` throws outside a react-server bundle; tests run server code directly.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    globalSetup: ["tests/setup/db.ts"],
    fileParallelism: false,
    // Tests never touch the dev database: DATABASE_URL points at the test database.
    env: {
      DATABASE_URL: resolveTestDatabaseUrl(),
      ROOT_DOMAIN: "matjari.localhost:3000",
      AUDIT_SALT: "test-audit-salt-0123456789",
      SEED_ADMIN_EMAIL: "admin@matjari.localhost",
      SEED_ADMIN_PASSWORD: "change-me-please",
    },
  },
});
