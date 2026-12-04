import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const fileEnv = loadEnv("test", process.cwd(), "");
const testDb =
  process.env.TEST_DATABASE_URL ??
  fileEnv.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/matjari_test";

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
      DATABASE_URL: testDb,
      ROOT_DOMAIN: "matjari.localhost:3000",
      SEED_ADMIN_EMAIL: "admin@matjari.localhost",
      SEED_ADMIN_PASSWORD: "change-me-please",
    },
  },
});
