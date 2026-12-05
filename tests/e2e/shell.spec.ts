import { test, expect } from "@playwright/test";

test("defaults to Arabic RTL and switches to English", async ({ page }) => {
  await page.goto("http://matjari.localhost:3000/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});

test("theme toggle switches to dark and persists", async ({ page }) => {
  await page.goto("http://matjari.localhost:3000/");
  await page.getByTestId("theme-toggle").click();
  await page.getByRole("menuitem", { name: /داكن|Dark/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("styles are applied (Tailwind renders)", async ({ page }) => {
  await page.goto("http://matjari.localhost:3000/");
  const cta = page.getByRole("link", { name: /إنشاء متجرك/ });
  await expect(cta).toHaveAttribute("href", "http://my.matjari.localhost:3000/signup");
  const bg = await cta.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("host routing renders each section", async ({ page }) => {
  await page.goto("http://admin.matjari.localhost:3000/");
  await expect(page).toHaveURL("http://admin.matjari.localhost:3000/login");
  await expect(page.getByTestId("section-name")).toHaveText("دخول لوحة الإدارة");
  await page.goto("http://my.matjari.localhost:3000/");
  await expect(page).toHaveURL("http://my.matjari.localhost:3000/login");
  await expect(page.getByRole("heading", { name: "دخول التاجر" })).toBeVisible();
  await page.goto("http://no-such-store.matjari.localhost:3000/");
  await expect(page.getByRole("heading", { name: "المتجر غير موجود" })).toBeVisible();
});
