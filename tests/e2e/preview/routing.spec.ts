import { expect, test } from "@playwright/test";
import { ADMIN, MY, ROOT, storefront } from "../support/fixtures";

// Preview path mode only (playwright.preview.config.ts): every section on one host.
test("path prefixes render each section on one host", async ({ page }) => {
  await page.goto(ROOT);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("link", { name: /إنشاء متجرك/ })).toHaveAttribute("href", `${MY}/signup`);

  await page.goto(ADMIN);
  await expect(page).toHaveURL(`${ADMIN}/login`);
  await expect(page.getByTestId("section-name")).toHaveText("دخول لوحة الإدارة");

  await page.goto(MY);
  await expect(page).toHaveURL(`${MY}/login`);
  await expect(page.getByRole("heading", { name: "دخول التاجر" })).toBeVisible();
  await expect(page.getByRole("link", { name: "أنشئ حساباً" })).toHaveAttribute("href", "/_dashboard/signup");

  const missing = await page.goto(storefront("no-such-store"));
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "المتجر غير موجود" })).toBeVisible();
  await expect(page.getByRole("link", { name: /العودة إلى/ })).toHaveAttribute("href", ROOT);

  for (const internal of ["/a", "/d/login", "/s/no-such-store", "/m"]) {
    expect((await page.goto(`${ROOT}${internal}`))?.status()).toBe(404);
  }
});
