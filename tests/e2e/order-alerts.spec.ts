import { expect, test } from "@playwright/test";
import { addShopData, createOwnerWithActiveStore, loginOwner, MY, placeTestOrder } from "./support/fixtures";

test("an open dashboard picks up a new order without reloading", async ({ page }) => {
  test.setTimeout(90_000);
  const owner = createOwnerWithActiveStore();
  addShopData(owner.slug);
  await loginOwner(page, owner.identifier, owner.password);
  await page.goto(`${MY}/orders`);
  await expect(page.getByTestId("alerts-card")).toBeVisible();
  await expect(page.getByText("لا توجد طلبات قيد التنفيذ. تظهر الطلبات الجديدة هنا.")).toBeVisible();

  placeTestOrder(owner.slug, "ليلى", "0944123456");
  // The page checks every 20 seconds.
  await expect(page.getByRole("link", { name: /#1001/ })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId("new-orders-badge").first()).toHaveText("1");
  await expect(page).toHaveTitle(/^\(1\) /);
});

test("the dashboard can be installed as an app", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  await loginOwner(page, owner.identifier, owner.password);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const res = await page.goto(new URL(href!, page.url()).href);
  const manifest = await res!.json();
  expect(manifest).toMatchObject({ display: "standalone", short_name: "Matjari" });
  expect(new URL(manifest.start_url, page.url()).href.replace(/\/$/, "")).toBe(MY);
  const icon = await page.goto(new URL(manifest.icons[1].src, page.url()).href);
  expect(icon!.headers()["content-type"]).toBe("image/png");
  const sw = await page.goto(new URL("/sw.js", page.url()).href);
  expect(await sw!.text()).toContain("notificationclick");
});
