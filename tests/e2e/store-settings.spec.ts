import { expect, test } from "./support/test";
import sharp from "sharp";
import { createOwnerWithActiveStore, loginOwner, MY, ROOT, storefront } from "./support/fixtures";

test("owner brands the store, adds contact and delivery; the storefront shows it", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  await loginOwner(page, owner.identifier, owner.password);

  // More → Settings → Identity
  await page.goto(`${MY}/more`);
  await page.getByRole("link", { name: /إعدادات المتجر/ }).click();
  await page.getByRole("link", { name: /هوية المتجر/ }).click();
  await page.getByLabel("وصف المتجر بالعربية").fill("أحذية بجودة عالية بأسعار مناسبة");
  const logo = await sharp({ create: { width: 800, height: 800, channels: 3, background: "#E9B44C" } }).png().toBuffer();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await expect(page.getByRole("button", { name: "تغيير الصورة" }).first()).toBeVisible();
  await page.getByRole("button", { name: "كحلي" }).click();
  await page.getByRole("button", { name: "مرجاني" }).click();
  await expect(page.getByLabel("لون مميّز مخصص").last()).toHaveValue("#F0785A");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم الحفظ")).toBeVisible();

  // Contact
  await page.goto(`${MY}/more/settings/contact`);
  await page.getByLabel("رقم واتساب").fill("0944 123 456");
  await page.getByLabel("إنستغرام").fill("@shoes.ali");
  await page.getByPlaceholder("الخدمة بالعربية").first().fill("تغليف هدايا");
  await page.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم الحفظ")).toBeVisible();

  // Delivery: enable store delivery to Damascus for 5000
  await page.goto(`${MY}/more/settings/delivery`);
  const card = page.locator("form").filter({ hasText: "توصيل من المتجر" });
  await card.getByRole("checkbox").first().check();
  await card.getByRole("checkbox", { name: "دمشق", exact: true }).check();
  await card.getByLabel(/الرسوم — دمشق/).fill("5000");
  await card.getByRole("button", { name: "حفظ" }).click();
  await expect(card.getByText("تم الحفظ")).toBeVisible();
  await page.reload();
  await expect(page.locator("form").filter({ hasText: "توصيل من المتجر" }).getByLabel(/الرسوم — دمشق/)).toHaveValue("5000");

  // Share card on home
  await page.goto(MY);
  await expect(page.getByRole("button", { name: "نسخ الرابط" })).toBeVisible();
  await expect(page.getByRole("img", { name: "رمز QR" })).toBeVisible();

  // Storefront: description and navy brand band; info page with WhatsApp and Instagram
  await page.goto(storefront(owner.slug));
  await expect(page.getByText("أحذية بجودة عالية بأسعار مناسبة")).toBeVisible();
  const logoSrc = await page.locator("header img").first().getAttribute("src");
  expect(logoSrc).toMatch(/stores\/.+\/logo\/[a-f0-9]+\.webp$/);
  await expect
    .poll(() => page.locator("header img").first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(512);
  const bg = await page.locator("header").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe("rgb(30, 58, 95)");
  const accent = await page.locator("[style*='--store-accent']").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--store-accent").trim());
  expect(accent).toBe("#F0785A");
  // Dark mode: the header becomes a deep navy, not a bright block.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect
    .poll(() => page.locator("header").first().evaluate((el) => getComputedStyle(el).backgroundColor))
    .not.toBe("rgb(30, 58, 95)");
  const darkBg = await page.locator("header").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const [r, g, b] = darkBg.match(/\d+/g)!.map(Number);
  expect(Math.max(r, g, b)).toBeLessThan(80);
  expect(b).toBeGreaterThan(r); // still navy
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("link", { name: "عن المتجر" }).click();
  await expect(page.getByRole("link", { name: "واتساب" })).toHaveAttribute("href", /wa\.me\/963944123456/);
  await expect(page.getByRole("link", { name: "إنستغرام" })).toHaveAttribute("href", "https://instagram.com/shoes.ali");
  await expect(page.getByText("تغليف هدايا")).toBeVisible();
});

test("staff-only areas: settings are owner-only (no settings link for staff is covered in unit tests); unknown info page 404", async ({ page }) => {
  const res = await page.goto(`${storefront("no-such-store")}/info`);
  expect(res?.status()).toBe(404);
});

test("home page has a store owner login; team page shows the plan limit on the default plan", async ({ page }) => {
  const owner = createOwnerWithActiveStore();
  await page.goto(ROOT);
  await page.getByRole("link", { name: "دخول أصحاب المتاجر" }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await loginOwner(page, owner.identifier, owner.password);
  await expect(page.getByText("احفظ رابط لوحة التحكم")).toBeVisible();
  await page.goto(`${MY}/more/settings/staff`);
  await expect(page.getByText("1 من 1 حسابات")).toBeVisible();
  await expect(page.getByText(/خطتك الحالية تتيح حساب المالك فقط/)).toBeVisible();
  await expect(page.getByRole("button", { name: "إضافة موظف" })).toHaveCount(0);
});
