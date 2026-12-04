import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // Lets modules that parse process.env at import time load without a .env file.
    env: {
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/matjari_test",
      ROOT_DOMAIN: "matjari.localhost:3000",
    },
  },
});
