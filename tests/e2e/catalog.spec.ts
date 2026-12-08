import { expect, follow, test } from "./support/test";
import sharp from "sharp";
import { createOwnerWithActiveStore, loginOwner, MY, storefront } from "./support/fixtures";

test("owner adds a category and products; the storefront shows active products by category", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  await loginOwner(page, owner.identifier, owner.password);

  // Category
  await page.goto(`${MY}/products`);
  await follow(page, page.getByRole("link", { name: "إدارة التصنيفات" }));
  await page.getByLabel("اسم التصنيف").last().fill("رجالي");
  await page.getByRole("button", { name: "إضافة تصنيف" }).click();
  await expect(page.getByText("0 منتج")).toBeVisible();

  // Product in the category
  await page.goto(`${MY}/products/new`);
  await page.getByLabel("اسم المنتج بالعربية").fill("حذاء جلد أسود");
  await page.getByLabel(/^السعر \(/).fill("150,000");
  await page.getByLabel("السعر قبل الخصم (اختياري)").fill("200000");
  await page.getByRole("checkbox", { name: "رجالي" }).check();
  await page.getByLabel("نوع المنتج").selectOption({ label: "أحذية" });
  await page.getByLabel("الخامة").fill("جلد طبيعي");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page).toHaveURL(/\/products\/[^/?]+\?created=1$/);
  await expect(page.getByText("تم إنشاء المنتج. أضف صوره الآن.")).toBeVisible();
  await expect(page.getByLabel("الخامة")).toHaveValue("جلد طبيعي");
  const photo = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#1E3A5F" } }).jpeg().toBuffer();
  await page.locator("#product-photo-input").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("الغلاف", { exact: true })).toBeVisible();
  // Sizes 41 and 42 in black, with stock
  await page.getByRole("button", { name: "41", exact: true }).click();
  await page.getByRole("button", { name: "42", exact: true }).click();
  await page.getByRole("button", { name: "أسود", exact: true }).click();
  await page.getByLabel("الكمية — 41 / أسود").fill("3");
  await page.getByLabel("الكمية — 42 / أسود").fill("2");
  await page.getByRole("button", { name: "حفظ الخيارات" }).click();
  await expect(page.getByText("تم حفظ الخيارات")).toBeVisible();
  await page.goto(`${MY}/products`);
  await expect(page.getByText("حذاء جلد أسود")).toBeVisible();
  await expect(page.getByText("2 خيار")).toBeVisible();

  // Second product, then hide it from the list
  await page.goto(`${MY}/products/new`);
  await page.getByLabel("اسم المنتج بالعربية").fill("صندل صيفي");
  await page.getByLabel(/^السعر \(/).fill("90000");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page).toHaveURL(/created=1$/);
  await page.goto(`${MY}/products`);
  await page.getByRole("button", { name: "إخفاء — صندل صيفي" }).click();
  await expect(page.getByRole("button", { name: "إظهار — صندل صيفي" })).toBeVisible();

  // Storefront
  await page.goto(storefront(owner.slug));
  await expect(page.getByText("حذاء جلد أسود")).toBeVisible();
  await expect(page.getByText("150,000 ل.س")).toBeVisible();
  await expect(page.getByText("200,000 ل.س")).toBeVisible();
  await expect
    .poll(() => page.locator("main li img").first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByText("صندل صيفي")).toHaveCount(0);
  await follow(page, page.getByRole("link", { name: "رجالي" }));
  await expect(page.getByText("حذاء جلد أسود")).toBeVisible();

  // Out of stock shows "sold out"
  await page.goto(`${MY}/products`);
  await expect(page.getByRole("button", { name: "نفد — حذاء جلد أسود" })).toHaveCount(0);
  await page.getByRole("button", { name: "إظهار — صندل صيفي" }).click();
  await page.getByRole("button", { name: "نفد — صندل صيفي" }).click();
  await expect(page.getByRole("button", { name: "متوفر — صندل صيفي" })).toBeVisible();
  await page.goto(storefront(owner.slug));
  await expect(page.getByText("نفد", { exact: true })).toBeVisible();

  // Checklist on the dashboard home
  await page.goto(MY);
  await expect(page.getByText("جهّز متجرك")).toBeVisible();
  await expect(page.getByRole("link", { name: "أضف أول منتج" })).toBeVisible();
});
