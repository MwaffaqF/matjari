import { expect, test } from "@playwright/test";
import { ADMIN, MY, createOwnerWithActiveStore, createSupportUser, loginAdmin, loginOwner } from "./support/fixtures";

// Admin and dashboard keep separate session cookies, so in preview path mode (one host) both can
// be signed in at once in the same browser. In subdomain mode the hosts differ anyway.
test("an owner session and an admin session coexist in one browser", async ({ page, context }) => {
  const owner = createOwnerWithActiveStore();
  const support = createSupportUser();

  await loginOwner(page, owner.identifier, owner.password);
  await expect(page.getByRole("heading", { name: owner.nameAr })).toBeVisible();
  // Section links stay inside the section in either mode.
  const nav = page.getByRole("navigation", { name: "القائمة الرئيسية" }).last();
  await nav.getByRole("link", { name: "الطلبات" }).click();
  await expect(page).toHaveURL(`${MY}/orders`);
  await expect(nav.getByRole("link", { name: "الطلبات" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "الرئيسية" }).click();
  await expect(page).toHaveURL(MY);

  const admin = await context.newPage();
  await loginAdmin(admin, support.identifier, support.password);
  await expect(admin.getByTestId("pending-count")).toBeVisible();

  const names = (await context.cookies()).map((c) => c.name);
  expect(names).toEqual(expect.arrayContaining(["matjari_session_dash", "matjari_session_admin"]));

  // Both stay signed in after the other logged in.
  await page.reload();
  await expect(page.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
  await admin.goto(`${ADMIN}/requests`);
  await expect(admin.getByRole("heading", { name: "طلبات المتاجر" })).toBeVisible();

  // Logging out of the dashboard leaves the admin session alone.
  await page.goto(`${MY}/more`);
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(page).toHaveURL(`${MY}/login`);
  await admin.reload();
  await expect(admin.getByRole("heading", { name: "طلبات المتاجر" })).toBeVisible();
  await page.goto(MY);
  await expect(page).toHaveURL(`${MY}/login`);
});
