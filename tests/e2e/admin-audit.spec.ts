import { expect, follow, test } from "./support/test";
import { ADMIN, addShopData, createAdminUser, createOwnerWithActiveStore, createSupportUser, loginAdmin, placeTestOrder } from "./support/fixtures";

test("support views a store's orders read-only; the admin sees the visit in the audit log", async ({ browser }) => {
  const owner = createOwnerWithActiveStore();
  addShopData(owner.slug);
  placeTestOrder(owner.slug, "ليلى", "0944123456");

  const supportPage = await (await browser.newContext()).newPage();
  const support = createSupportUser();
  await loginAdmin(supportPage, support.identifier, support.password);
  await supportPage.goto(`${ADMIN}/stores?q=${owner.slug}`);
  await follow(supportPage, supportPage.getByRole("link", { name: new RegExp(owner.nameAr) }));
  await follow(supportPage, supportPage.getByRole("link", { name: "عرض لوحة التحكم (للقراءة فقط)" }));
  await expect(supportPage.getByTestId("view-banner")).toContainText("للقراءة فقط");
  await follow(supportPage, supportPage.getByRole("link", { name: /#1001/ }));
  await expect(supportPage.getByText("ليلى")).toBeVisible();
  await expect(supportPage.getByRole("button", { name: "تأكيد الطلب" })).toHaveCount(0);
  // The audit log is for admins only.
  const res = await supportPage.goto(`${ADMIN}/audit`);
  expect(res?.status()).toBe(404);

  const adminPage = await (await browser.newContext()).newPage();
  const admin = createAdminUser();
  await loginAdmin(adminPage, admin.identifier, admin.password);
  await adminPage.goto(`${ADMIN}/audit?store=${owner.slug}&action=support.store_viewed`);
  const list = adminPage.getByTestId("audit-list");
  await expect(list.getByText("support.store_viewed").first()).toBeVisible();
  await expect(list.getByText(support.identifier).first()).toBeVisible();
});
