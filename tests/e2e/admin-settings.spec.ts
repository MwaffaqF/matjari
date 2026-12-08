import { randomUUID } from "node:crypto";
import { expect, follow, test } from "./support/test";
import { ADMIN, createAdminUser, createSupportUser, loginAdmin } from "./support/fixtures";

test("admin adds a product type field and a city", async ({ page }) => {
  const admin = createAdminUser();
  const tag = randomUUID().slice(0, 6);
  await loginAdmin(page, admin.identifier, admin.password);
  await page.goto(`${ADMIN}/settings`);
  await follow(page, page.getByRole("link", { name: /أنواع المنتجات/ }));
  await page.getByLabel("المفتاح (أحرف لاتينية، لا يتغيّر)").fill(`perfume_${tag.replace(/-/g, "")}`.toLowerCase().replace(/[^a-z0-9_]/g, "a"));
  await page.getByLabel("الاسم بالعربية").fill(`عطور ${tag}`);
  await page.getByLabel("الاسم بالإنجليزية").fill(`Perfume ${tag}`);
  await page.getByRole("button", { name: "إضافة" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`عطور ${tag}`) })).toBeVisible();

  const newField = page.locator("form").filter({ has: page.getByRole("button", { name: "إضافة حقل" }) });
  await newField.getByLabel("المفتاح (أحرف لاتينية، لا يتغيّر)").fill("size_ml");
  await newField.getByLabel("الاسم بالعربية").fill("الحجم");
  await newField.getByLabel(/الخيارات/).fill("50 مل | 50 ml\n100 مل | 100 ml");
  await newField.getByLabel("ينشئ خيارات لها مخزونها (مقاس، لون)").check();
  await newField.getByRole("button", { name: "إضافة حقل" }).click();
  await expect(page.getByTestId("attr-size_ml")).toBeVisible();

  // A city for Syria (ordered last so other tests' first city stays the same).
  await page.goto(`${ADMIN}/settings/locations`);
  await follow(page, page.getByRole("link", { name: /مدينة/ }).first());
  const newCity = page.getByTestId("new-city");
  await newCity.getByLabel("الاسم بالعربية").fill(`بلدة ${tag}`);
  await newCity.getByLabel("الاسم بالإنجليزية").fill(`Town ${tag}`);
  await newCity.getByLabel("الترتيب").fill("999");
  await newCity.getByRole("button", { name: "إضافة" }).click();
  await expect(page.getByLabel("الاسم بالإنجليزية").and(page.locator(`[value="Town ${tag}"]`))).toBeVisible();
});

test("support cannot open platform settings", async ({ page }) => {
  const support = createSupportUser();
  await loginAdmin(page, support.identifier, support.password);
  const res = await page.goto(`${ADMIN}/settings`);
  expect(res?.status()).toBe(404);
});
