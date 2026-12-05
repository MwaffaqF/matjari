import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

export const MY = "http://my.matjari.localhost:3000";
export const ADMIN = "http://admin.matjari.localhost:3000";
export const storefront = (slug: string) => `http://${slug}.matjari.localhost:3000`;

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
export const suspendStore = (slug: string) => runFixture("suspend", { slug });
export const resetPassword = (identifier: string) =>
  runFixture<{ password: string }>("reset-password", { identifier }).password;

/** Logs in on the merchant site (Arabic UI). */
export async function loginOwner(page: Page, identifier: string, password: string): Promise<void> {
  await page.goto(`${MY}/login`);
  await page.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(identifier);
  await page.getByLabel("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}
