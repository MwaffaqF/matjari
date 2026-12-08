import { expect, follow, test } from "./support/test";
import { ADMIN, createAdminUser, createOwnerWithActiveStore, createSupportUser, loginAdmin, storefront } from "./support/fixtures";

test("admin manages a store: add-on, suspend and reactivate; resets the owner's password", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  const admin = createAdminUser();
  await loginAdmin(page, admin.identifier, admin.password);
  await expect(page.getByTestId("active-count")).toBeVisible();

  await page.goto(`${ADMIN}/stores?q=${owner.slug}`);
  await follow(page, page.getByRole("link", { name: new RegExp(owner.nameAr) }));
  await expect(page.getByRole("heading", { name: owner.nameAr })).toBeVisible();

  // Add-on
  const addon = page.getByTestId("addon-extra_staff_accounts");
  await addon.getByRole("button", { name: "تفعيل" }).click();
  await expect(addon.getByText("مفعّلة")).toBeVisible();

  // Suspend, check the storefront, reactivate
  page.once("dialog", (d) => d.accept());
  await page.getByLabel("سبب الإيقاف (يراه المالك)").fill("مراجعة المحتوى");
  await page.getByRole("button", { name: "إيقاف المتجر" }).click();
  await expect(page.getByText("موقوف: مراجعة المحتوى")).toBeVisible();
  const store = await page.context().newPage();
  await store.goto(storefront(owner.slug));
  await expect(store.getByText("المتجر غير متاح مؤقتاً")).toBeVisible();
  await page.getByRole("button", { name: "إعادة تفعيل المتجر" }).click();
  await expect(page.getByRole("button", { name: "إيقاف المتجر" })).toBeVisible();
  await store.reload();
  await expect(store.getByText("المتجر غير متاح مؤقتاً")).toHaveCount(0);

  // Accounts: reset the owner's password
  await page.goto(`${ADMIN}/accounts?q=${owner.identifier}`);
  const row = page.getByTestId("account-row").filter({ hasText: owner.identifier });
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "إعادة تعيين كلمة المرور" }).click();
  await expect(row.getByTestId("temp-password")).toHaveText(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
});

test("support sees stores read-only", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  const support = createSupportUser();
  await loginAdmin(page, support.identifier, support.password);
  await page.goto(`${ADMIN}/stores?q=${owner.slug}`);
  await follow(page, page.getByRole("link", { name: new RegExp(owner.nameAr) }));
  await expect(page.getByText("للعرض فقط: التعديل للمشرفين.")).toBeVisible();
  await expect(page.getByRole("button", { name: "إيقاف المتجر" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تفعيل" })).toHaveCount(0);
});
