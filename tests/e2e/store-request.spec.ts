import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  ADMIN,
  MY,
  approveRequest,
  createOwnerWithActiveStore,
  createOwnerWithRequest,
  loginOwner,
  rejectRequest,
  resetPassword,
  storefront,
  suspendStore,
} from "./support/fixtures";

test("owner requests a store, admin approves, owner reaches the dashboard", async ({ browser }) => {
  const owner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await owner.goto("http://my.matjari.localhost:3000/signup");
  await owner.getByLabel("الاسم").fill("علي");
  await owner.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill("0944 123 456");
  await owner.getByLabel("كلمة المرور").fill("secret123");
  await owner.getByRole("button", { name: "إنشاء حساب" }).click();
  await owner.getByLabel("اسم المتجر بالعربية").fill("أحذية علي");
  await owner.getByLabel("رابط المتجر").fill("shoes-ali");
  await expect(owner.getByText("shoes-ali.matjari.localhost:3000")).toBeVisible();
  await expect(owner.getByText("الرابط متاح")).toBeVisible();
  await owner.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(owner.getByText("طلبك قيد المراجعة")).toBeVisible();
  await owner.goto("http://my.matjari.localhost:3000/"); // guarded page
  await expect(owner).toHaveURL(/\/request$/);

  const cust = await browser.newPage();
  await cust.goto("http://shoes-ali.matjari.localhost:3000/");
  await expect(cust.getByText("قريباً")).toBeVisible();

  const admin = await browser.newPage();
  await admin.goto("http://admin.matjari.localhost:3000/login");
  await admin.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(process.env.SEED_ADMIN_EMAIL!);
  await admin.getByLabel("كلمة المرور").fill(process.env.SEED_ADMIN_PASSWORD!);
  await admin.getByRole("button", { name: "تسجيل الدخول" }).click();
  // The seeded admin must replace the seeded password at first login.
  await expect(admin).toHaveURL(/\/change-password$/);
  await admin.getByLabel("كلمة المرور الحالية").fill(process.env.SEED_ADMIN_PASSWORD!);
  await admin.getByLabel("كلمة المرور الجديدة").fill("admin-new-secret");
  await admin.getByRole("button", { name: "تغيير كلمة المرور" }).click();
  await expect(admin.getByTestId("pending-count")).toBeVisible();
  await admin.goto("http://admin.matjari.localhost:3000/requests");
  await admin.getByRole("row", { name: /أحذية علي/ }).getByRole("button", { name: "قبول" }).click();
  // Other tests may leave pending requests behind, so check this row only.
  await expect(admin.getByRole("row", { name: /أحذية علي/ })).toHaveCount(0);

  await owner.goto("http://my.matjari.localhost:3000/");
  await expect(owner.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
  await cust.reload();
  await expect(cust.getByText("أحذية علي")).toBeVisible();
  await expect(cust.getByText("Matjari")).toBeVisible(); // branding footer on default plan
});

test("rejected request shows the reason and can be resent", async ({ page }) => {
  const owner = createOwnerWithRequest();
  rejectRequest(owner.slug, "الاسم غير واضح");

  await loginOwner(page, owner.identifier, owner.password);
  await expect(page).toHaveURL(/\/request$/);
  await expect(page.getByText("الاسم غير واضح")).toBeVisible();
  await expect(page.getByLabel("اسم المتجر بالعربية")).toHaveValue(owner.nameAr);
  await expect(page.getByLabel("رابط المتجر")).toHaveValue(owner.slug);
  // Its own link is not reported as taken.
  await expect(page.getByText("الرابط متاح")).toBeVisible();

  await page.getByLabel("اسم المتجر بالعربية").fill(`${owner.nameAr} الجديد`);
  await page.getByRole("button", { name: "إعادة إرسال الطلب" }).click();
  await expect(page.getByText("طلبك قيد المراجعة")).toBeVisible();
  await expect(page.getByText(`${owner.nameAr} الجديد`)).toBeVisible();
  await expect(page.getByText("الاسم غير واضح")).toHaveCount(0);
});

test("an owner session does not open the admin site", async ({ page }) => {
  const owner = createOwnerWithRequest();
  await loginOwner(page, owner.identifier, owner.password);
  await expect(page).toHaveURL(/\/request$/);

  await page.goto(`${ADMIN}/requests`);
  await expect(page).toHaveURL(`${ADMIN}/login`);
  await expect(page.getByRole("heading", { name: "دخول لوحة الإدارة" })).toBeVisible();

  // Owner credentials are refused on the admin site.
  await page.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(owner.identifier);
  await page.getByLabel("كلمة المرور").fill(owner.password);
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await expect(page.getByText("بيانات الدخول غير صحيحة")).toBeVisible();
  await expect(page).toHaveURL(`${ADMIN}/login`);

  // Internal route prefixes are never reachable directly.
  const res = await page.goto(`${MY}/a/requests`);
  expect(res?.status()).toBe(404);
});

test("forced password change after support reset", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  const temp = resetPassword(owner.identifier);

  await loginOwner(page, owner.identifier, temp);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto(`${MY}/`);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto(`${MY}/request`);
  await expect(page).toHaveURL(/\/change-password$/);

  // Keeping the temporary password is refused.
  await page.getByLabel("كلمة المرور الحالية").fill(temp);
  await page.getByLabel("كلمة المرور الجديدة").fill(temp);
  await page.getByRole("button", { name: "تغيير كلمة المرور" }).click();
  await expect(page.getByText("يجب أن تختلف كلمة المرور الجديدة عن الحالية")).toBeVisible();

  await page.getByLabel("كلمة المرور الحالية").fill(temp);
  await page.getByLabel("كلمة المرور الجديدة").fill("brand-new-secret");
  await page.getByRole("button", { name: "تغيير كلمة المرور" }).click();
  await expect(page.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
  await expect(page.getByRole("heading", { name: owner.nameAr })).toBeVisible();

  // The current session survived the change; the new password works after logging out.
  await page.reload();
  await expect(page.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
  await page.goto(`${MY}/more`);
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await loginOwner(page, owner.identifier, "brand-new-secret");
  await expect(page.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
});

test("suspended store shows unavailable page", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  await page.goto(storefront(owner.slug));
  await expect(page.getByText(owner.nameAr)).toBeVisible();

  suspendStore(owner.slug);
  await page.reload();
  await expect(page.getByText("المتجر غير متاح مؤقتاً")).toBeVisible();
  await expect(page.getByText(owner.nameAr)).toHaveCount(0);

  const missing = await page.goto(storefront(`missing-${randomUUID().slice(0, 8)}`));
  expect(missing?.status()).toBe(404);
  await expect(page.getByText("المتجر غير موجود")).toBeVisible();
});

test("the whole flow works in English", async ({ page }) => {
  const tag = randomUUID().slice(0, 8);
  const slug = `sara-${tag}`;
  await page.goto(`${MY}/signup`);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByLabel("Name").fill("Sara");
  await page.getByLabel("Phone or email").fill(`sara-${tag}@example.test`);
  await page.getByLabel("Password").fill("secret123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/request$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByLabel("Store name in Arabic").fill("متجر سارة");
  await page.getByLabel("Store name in English").fill("Sara's Store");
  await page.getByLabel("Store link").fill("admin");
  await expect(page.getByText("This link is reserved")).toBeVisible();
  await page.getByLabel("Store link").fill(slug);
  await expect(page.getByText(`${slug}.matjari.localhost:3000`)).toBeVisible();
  await expect(page.getByText("This link is available")).toBeVisible();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Your request is under review")).toBeVisible();
  await expect(page.getByText("Sara's Store")).toBeVisible();

  approveRequest(slug);
  await page.goto(`${MY}/`);
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sara's Store" })).toBeVisible();
  await page.goto(`${MY}/orders`);
  await expect(page.getByText("Coming soon")).toBeVisible();
});
