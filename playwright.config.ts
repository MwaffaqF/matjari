import "dotenv/config";
import { defineConfig } from "@playwright/test";
import { resolveTestDatabaseUrl } from "./tests/setup/test-db-url";

// E2E never touches the dev database: the web server, global setup and fixtures all use the
// test database. Workers inherit this process's environment.
process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.ROOT_DOMAIN ??= "matjari.localhost:3000";
process.env.AUDIT_SALT ??= "test-audit-salt-0123456789";
process.env.SEED_ADMIN_EMAIL ??= "admin@matjari.localhost";
process.env.SEED_ADMIN_PASSWORD ??= "change-me-please";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // Preview-path-mode-only specs run under playwright.preview.config.ts.
  testIgnore: "preview/**",
  globalSetup: "./tests/e2e/support/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    viewport: { width: 390, height: 844 },
    baseURL: "http://localhost:3000",
  },
  webServer: {
    command: "npm run dev",
    port: 3000,
    // Never reuse a server that might be connected to the dev database.
    reuseExistingServer: false,
    timeout: 180_000,
    env: { ...(process.env as Record<string, string>), DATABASE_URL: process.env.DATABASE_URL },
  },
});
