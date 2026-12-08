import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

/**
 * Section origins for the mode under test: subdomains (playwright.config.ts) or one host with
 * path prefixes (playwright.preview.config.ts sets PREVIEW_PATH_ROUTING=true, ROOT_DOMAIN=localhost:3000).
 */
export const PREVIEW = process.env.PREVIEW_PATH_ROUTING === "true";
const ROOT_DOMAIN = process.env.ROOT_DOMAIN!;
export const ROOT = `http://${ROOT_DOMAIN}`;
export const MY = PREVIEW ? `${ROOT}/_dashboard` : `http://my.${ROOT_DOMAIN}`;
export const ADMIN = PREVIEW ? `${ROOT}/_admin` : `http://admin.${ROOT_DOMAIN}`;
/** A store's address as the UI writes it (no scheme). */
export const storeDisplay = (slug: string) => (PREVIEW ? `${ROOT_DOMAIN}/_s/${slug}` : `${slug}.${ROOT_DOMAIN}`);
export const storefront = (slug: string) => `http://${storeDisplay(slug)}`;

const CLI = path.join(__dirname, "fixture-cli.ts");

/** Runs a fixture command in a child process against the test database. */
function runFixture<T>(command: string, args: Record<string, string>): T {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  const out = execFileSync("npx", ["tsx", "--conditions=react-server", CLI, command, JSON.stringify(args)], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  const lines = out.trim().split("\n");
  return JSON.parse(lines[lines.length - 1]) as T;
}

export type TestOwner = { identifier: string; password: string; nameAr: string; slug: string };

/** An owner account (email) with a pending store request, created through the server functions. */
export function createOwnerWithRequest(): TestOwner {
  const tag = randomUUID().slice(0, 8);
  const owner = {
    identifier: `owner-${tag}@example.test`,
    password: "secret123",
    nameAr: `متجر ${tag}`,
    slug: `store-${tag}`,
  };
  runFixture("owner-with-request", { ...owner, name: `Owner ${tag}` });
  return owner;
}

export function createOwnerWithActiveStore(): TestOwner {
  const owner = createOwnerWithRequest();
  approveRequest(owner.slug);
  return owner;
}

export const approveRequest = (slug: string) => runFixture("approve", { slug });
export const rejectRequest = (slug: string, reason: string) => runFixture("reject", { slug, reason });
export const addShopData = (slug: string) => runFixture<{ productId: string; cityNameAr: string }>("shop", { slug });
export const placeTestOrder = (slug: string, name: string, phone: string) =>
  runFixture<{ orderNumber: number }>("place-order", { slug, name, phone });
export const suspendStore = (slug: string) => runFixture("suspend", { slug });
/** A support-role platform user with a password that needs no change, created through the server functions. */
export function createSupportUser(): { identifier: string; password: string } {
  const tag = randomUUID().slice(0, 8);
  const user = { identifier: `support-${tag}@example.test`, password: "secret123" };
  runFixture("support-user", { ...user, name: `Support ${tag}` });
  return user;
}

/** A platform admin with a password that needs no change. */
export function createAdminUser(): { identifier: string; password: string } {
  const tag = randomUUID().slice(0, 8);
  const user = { identifier: `admin-${tag}@example.test`, password: "secret123" };
  runFixture("admin-user", { ...user, name: `Admin ${tag}` });
  return user;
}

export const resetPassword = (identifier: string) =>
  runFixture<{ password: string }>("reset-password", { identifier }).password;

/** Logs in on the admin site (Arabic UI). */
export async function loginAdmin(page: Page, identifier: string, password: string): Promise<void> {
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(identifier);
  await page.getByLabel("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 30_000 });
}

/** Logs in on the merchant site (Arabic UI). */
export async function loginOwner(page: Page, identifier: string, password: string): Promise<void> {
  await page.goto(`${MY}/login`);
  await page.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(identifier);
  await page.getByLabel("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 30_000 });
}
