import { expect, follow, test } from "./support/test";
import { addShopData, createOwnerWithActiveStore, loginOwner, MY, storefront } from "./support/fixtures";

test("owner creates offers; the store shows the banner and discounted prices; checkout applies them", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  addShopData(owner.slug);
  await loginOwner(page, owner.identifier, owner.password);

  // A whole-store 10% offer with a banner.
  await page.goto(`${MY}/offers`);
  await expect(page.getByText("لا توجد عروض بعد")).toBeVisible();
  await follow(page, page.getByRole("link", { name: "عرض جديد" }));
  await page.getByLabel("اسم العرض بالعربية").fill("تخفيضات الشتاء");
  await page.getByLabel(/نسبة الخصم/).fill("10");
  await expect(page.getByText("90,000 ل.س")).toBeVisible(); // preview
  await page.getByLabel("المناسبة بالعربية (اختياري)").fill("عروض الشتاء");
  await page.getByRole("button", { name: "حفظ العرض" }).click();
  await expect(page.getByText("تم حفظ العرض.")).toBeVisible();
  await expect(page.getByText("يعمل الآن")).toBeVisible();

  // A 20% offer on the product: the dashboard asks to move it out of the store offer.
  await follow(page, page.getByRole("link", { name: "عرض جديد" }));
  await page.getByLabel("اسم العرض بالعربية").fill("عرض الأحذية");
  await page.getByLabel(/نسبة الخصم/).fill("20");
  await page.getByRole("radio", { name: "منتجات أختارها" }).check();
  await page.getByRole("checkbox", { name: /حذاء رياضي/ }).check();
  await page.getByLabel("اعرض لافتة في الصفحة الرئيسية للمتجر").uncheck();
  await page.getByRole("button", { name: "حفظ العرض" }).click();
  await expect(page.getByText("هل تنقل هذه المنتجات إلى العرض الجديد؟")).toBeVisible();
  await expect(page.getByText(/حذاء رياضي — في «تخفيضات الشتاء»/)).toBeVisible();
  await page.getByRole("button", { name: "انقلها إلى هذا العرض" }).click();
  await expect(page.getByText("تم حفظ العرض.")).toBeVisible();
  await expect(page.getByText("منتج نُقل إلى عرض آخر")).toBeVisible();

  // Storefront
  const home = storefront(owner.slug);
  await page.goto(home);
  await expect(page.getByTestId("offer-banner")).toContainText("عروض الشتاء");
  await expect(page.getByTestId("offer-badge")).toHaveText("-20%");
  await expect(page.getByText("80,000 ل.س")).toBeVisible();
  await follow(page, page.getByRole("link", { name: /حذاء رياضي/ }));
  await expect(page.getByTestId("product-price")).toHaveText("80,000 ل.س");
  await page.getByRole("button", { name: "41", exact: true }).click();
  await page.getByRole("button", { name: "أضف إلى السلة" }).click();
  await follow(page, page.getByRole("link", { name: "إتمام الطلب" }));
  await page.getByRole("radio", { name: "استلام من المتجر" }).check();
  await expect(page.getByTestId("order-discount")).toHaveText("-20,000 ل.س");
  await expect(page.getByTestId("order-total")).toHaveText("80,000 ل.س");
  await page.getByLabel("الاسم").fill("سارة");
  await page.getByLabel("رقم الهاتف").fill("0933123456");
  await page.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(page.getByText("الإجمالي: 80,000 ل.س")).toBeVisible();
});
