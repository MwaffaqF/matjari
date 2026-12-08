import { expect, follow, test } from "./support/test";
import { addShopData, createOwnerWithActiveStore, loginOwner, MY, ROOT, storefront } from "./support/fixtures";

test("a customer picks a size, adds to cart and places an order", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  const { cityNameAr } = addShopData(owner.slug);
  const home = storefront(owner.slug);

  await page.goto(home);
  await follow(page, page.getByRole("link", { name: /حذاء رياضي/ }));
  await expect(page.getByRole("heading", { name: "حذاء رياضي" })).toBeVisible();
  await expect(page.getByRole("button", { name: "اختر الخيارات أولًا" })).toBeDisabled();
  await page.getByRole("button", { name: "42", exact: true }).click();
  await expect(page.getByRole("button", { name: "نفدت الكمية" })).toBeDisabled();
  await page.getByRole("button", { name: "41", exact: true }).click();
  await page.getByRole("button", { name: "زيادة" }).click();
  await page.getByRole("button", { name: "أضف إلى السلة" }).click();
  await expect(page.getByText("أُضيف إلى سلتك")).toBeVisible();
  await expect(page.getByTestId("cart-button")).toContainText("2");

  await follow(page, page.getByRole("link", { name: "إتمام الطلب" }));
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  await expect(page.getByTestId("cart-line")).toContainText("200,000 ل.س");
  await page.getByLabel("الاسم").fill("سارة");
  await page.getByLabel("رقم الهاتف").fill("0933 123 456");
  await page.getByRole("radio", { name: "توصيل المتجر" }).check();
  await page.getByLabel("المدينة").selectOption({ label: `${cityNameAr} · 5,000 ل.س` });
  await page.getByLabel(/تفاصيل العنوان/).fill("المزة، شارع 1");
  await expect(page.getByTestId("order-total")).toHaveText("205,000 ل.س");
  await page.getByRole("button", { name: "إرسال الطلب" }).click();

  await expect(page.getByRole("heading", { name: "وصلنا طلبك" })).toBeVisible();
  await expect(page.getByTestId("order-number")).toHaveText("#1001");
  await expect(page.getByText("3456")).toBeVisible();
  await expect(page.getByRole("link", { name: "راسل المتجر على واتساب" })).toHaveAttribute("href", /^https:\/\/wa\.me\/963933000111\?text=/);
  await expect(page.getByTestId("cart-button")).not.toContainText("2");

  // The cart is empty afterwards.
  await page.goto(`${home}/checkout`);
  await expect(page.getByText("سلتك فارغة.")).toBeVisible();

  // The owner sees the new order, calls up the details and moves it along.
  await loginOwner(page, owner.identifier, owner.password);
  await expect(page.getByText("لديك طلب جديد")).toBeVisible();
  await page.goto(`${MY}/orders`);
  await expect(page.getByTestId("new-orders-badge").first()).toHaveText("1");
  await follow(page, page.getByRole("link", { name: /#1001/ }));
  await expect(page.getByText("0933123456").or(page.getByText("+963933123456"))).toBeVisible();
  await expect(page.getByRole("link", { name: "اتصال" })).toHaveAttribute("href", "tel:+963933123456");
  await expect(page.getByRole("link", { name: "واتساب" })).toHaveAttribute("href", /^https:\/\/wa\.me\/963933123456\?text=/);
  await expect(page.getByText("2 × 100,000 ل.س")).toBeVisible();
  await page.getByRole("button", { name: "تأكيد الطلب" }).click();
  await expect(page.getByText("مؤكد").first()).toBeVisible();
  await page.getByRole("button", { name: "خرج للتوصيل" }).click();
  await page.getByRole("button", { name: "تم التسليم" }).click();
  await expect(page.getByText("مكتمل").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "إلغاء الطلب" })).toHaveCount(0);
  await page.goto(`${MY}/orders?tab=completed`);
  await expect(page.getByRole("link", { name: /#1001/ })).toBeVisible();
});

test("internal paths with a file extension are not reachable directly", async ({ page }) => {
  // Through the browser: Node's resolver does not know the *.localhost test hosts.
  const res = await page.goto(`${ROOT}/s/x/p/1.png`);
  expect(res?.status()).toBe(404);
  // The proxy's own empty 404, not a rendered page from the internal route.
  expect(await res?.text()).toBe("");
});
