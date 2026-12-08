import "./tests/e2e/support/preview-env";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * The same app in preview path mode (PREVIEW_PATH_ROUTING=true, ROOT_DOMAIN=localhost:3000), as on
 * a single vercel.app address: sections live under /_dashboard, /_admin and /_s/{slug}. Runs the
 * store-request flow and the session tests with path URLs, plus preview-only routing checks.
 */
export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: ["store-request.spec.ts", "sessions.spec.ts", "store-settings.spec.ts", "catalog.spec.ts", "ordering.spec.ts", "admin.spec.ts", "admin-audit.spec.ts", "admin-settings.spec.ts", "order-alerts.spec.ts", "offers.spec.ts", "preview/**/*.spec.ts"],
  outputDir: "test-results/preview",
});
