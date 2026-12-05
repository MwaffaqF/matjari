# Plan 2A: Isolation Hardening, Image Storage and Store Settings — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the cross-store linking gap in the database, add image uploads, and let an approved owner set up their store from a phone: identity (names, logo, cover, colours), contact and social links, services, delivery methods with city fees, staff accounts within their plan, and a share card — with the storefront showing the store's own branding and an info page.

**Architecture:** Same single Next.js app. Store-owned child rows get composite foreign keys `(storeId, parentId) → (storeId, id)` so the database refuses cross-store links; `scopedDb` additionally refuses relation traversal into platform models. The `Store` row itself is unscoped by design, so all store-settings writes go through `server/stores/settings.ts`, which takes the store id only from `requireStoreAccess()`. Images go through one storage module (S3-compatible driver for Cloudflare R2 in production, memory driver in tests, local-disk driver in development), are downsized in the browser, then re-encoded to WebP by `sharp` on the server.

**Tech Stack:** as Plan 1, plus `@aws-sdk/client-s3`, `sharp`, `uqr` (QR codes).

**Spec:** `docs/superpowers/specs/2026-12-04-matjari-platform-design.md` (sections 4.3, 6, 7.2 store info page, 8.2, 8.3 store settings, 10, 12, 12.1, 14). Follow-ups: `docs/superpowers/plans/2026-12-05-plan-1-follow-ups.md`.

### Plan 2 series
- **2A (this plan):** isolation hardening, image storage, store settings, delivery, staff, share card, storefront branding and info page.
- **2B:** categories, products (form, list, quick toggles), product images slider, variants, store custom attributes, setup checklist.
- **2C:** offers (single offer per item, move prompt, schedule, occasion banner), pricing engine used by the storefront in Plan 3.

## Global Constraints

- All Plan 1 global constraints still hold (Arabic default RTL, logical CSS only, all copy from `messages/ar.json` + `messages/en.json`, Western digits, light/dark, phone-first 390×844, bilingual `*Ar`/`*En` with Arabic fallback, money as `*Minor` integers, pages never import Prisma, store-owned data only via `scopedDb`).
- Every URL/redirect/link is built with `server/routing/urls.ts` (`sectionPath`, `sectionUrl`, `storeUrl`, `storeDisplayHost`) so both subdomain and preview path modes keep working.
- The store id for any dashboard write comes only from `requireStoreAccess()`; never from form data. Owner-only actions use `requireStoreAccess({ roles: ["owner"] })`.
- Every settings change, staff change and upload writes an `AuditLog` row with the store id and the client IP (`requestClientIp()`).
- Uploads: images only (JPEG, PNG, WebP; HEIC is converted in the browser where supported, otherwise rejected with a clear message), at most 4 MB per request after browser downsizing (Vercel's request limit is 4.5 MB), re-encoded to WebP by `sharp`, metadata stripped.
- Matjari brand tokens (spec 12.1) style the dashboard; the storefront uses the store's own colours on the neutral base, contrast-checked to WCAG AA in both themes.
- Tests and e2e use only the `_test` database. E2E runs in both suites (`npm run test:e2e` = subdomain + preview).

## Review Focus

1. **A crafted form or request naming another store's id** (category, delivery method, staff user, image key): must be rejected or not found, never applied. Pinned in Task 1 (DB composite FKs) and Tasks 5–7 tests.
2. **A brand colour that is too light or too dark** (e.g. `#FFF6A0`, `#111111`): the storefront still shows readable text in light and dark mode. Pinned in Task 4 (`deriveBrandPalette`).
3. **A large phone photo (12 MP, HEIC or 8 MB JPEG)** chosen as logo/cover: the browser downsizes it before upload; if it still exceeds 4 MB or isn't an image, the owner gets a translated error, nothing is stored. Pinned in Task 3.
4. **Owner on the default plan adds staff** (staff limit 1 = owner only): blocked with an upgrade message; with the `extra_staff_accounts` add-on it works, and a staff member cannot open owner-only settings. Pinned in Task 7.
5. **City fee typed in local formats** (`5,000`, `٥٠٠٠`, `5000 ل.س`): parsed with the store currency's decimals or rejected with a clear message; never stored ×100 wrong. Pinned in Task 6.

---

## File Structure

```
prisma/schema.prisma, prisma/migrations/<ts>_isolation_composite_fks/       (Task 1)
server/db/client.ts                                                          (Task 1: traversal + cursor rules)
server/storage/storage.ts, drivers/s3.ts, drivers/memory.ts, drivers/local.ts (Task 3)
server/images/process.ts                                                     (Task 3: sharp pipeline)
components/upload/image-picker.tsx, lib/client-resize.ts                     (Task 3)
server/stores/settings.ts                                                    (Tasks 2, 4, 5)
server/lib/color.ts                                                          (Task 4: deriveBrandPalette)
server/stores/delivery.ts                                                    (Task 6)
server/stores/staff.ts                                                       (Task 7)
app/(dashboard)/d/(app)/more/settings/{page,identity,contact,delivery,staff}/page.tsx + actions.ts
components/dashboard/settings/*.tsx
app/(dashboard)/d/(app)/page.tsx (share card)                                (Task 8)
app/(storefront)/s/[slug]/{layout,page}.tsx, info/page.tsx, components/storefront/*  (Task 9)
tests/unit/**, tests/e2e/store-settings.spec.ts
```

---

### Task 1: Isolation hardening — composite foreign keys and traversal rules

**Files:**
- Modify: `prisma/schema.prisma`; Create: migration `isolation_composite_fks`
- Modify: `server/db/client.ts`
- Test: `tests/unit/db/composite-fks.test.ts`, `tests/unit/db/scoped.test.ts` (extend)

**Interfaces:**
- Produces (schema): every store-owned parent model gains `@@unique([storeId, id])`: `Category`, `Product`, `ProductVariant`, `Offer`, `DeliveryMethod`, `Order`. Every child relation to such a parent uses both columns, e.g. `ProductImage.product Product @relation(fields: [storeId, productId], references: [storeId, id], onDelete: Cascade)`. Applies to: `ProductImage→Product`, `ProductVariant→Product`, `Category.parent→Category`, `OfferTarget→Offer|Product|Category`, `StoreCity→DeliveryMethod`, `OrderItem→Order|Product|ProductVariant|Offer`, `OrderStatusChange→Order`, `Order→DeliveryMethod`, `ProductCategory→Product|Category`.
- Produces (schema): explicit join model `ProductCategory { storeId, productId, categoryId, @@id([productId, categoryId]), @@index([storeId]) }` replacing the implicit `_CategoryToProduct` (added to `STORE_SCOPED_MODELS`).
- Produces (schema, follow-ups): `Offer.value` replaced by `percentOff Int?` and `amountOffMinor Int?` with a DB CHECK that exactly one is set matching `type`; `OfferTarget.category` `onDelete: Cascade`; partial unique indexes on `AttributeDefinition`: `(productTypeId, key) WHERE storeId IS NULL` and `(productTypeId, storeId, key) WHERE storeId IS NOT NULL` (raw SQL in the migration).
- Produces (`scopedDb`): `include`/`select`/relation filters (`some`/`every`/`none`/`is`/`isNot` and nested `where`) on a scoped model may only traverse to other models in `STORE_SCOPED_MODELS` (safe now that composite FKs guarantee same-store children); traversal into any other model (e.g. `productType`, `store`, `user`) throws `StoreScopeError`, except the read-only reference models (`Currency`, `Country`, `City`, `Plan`, `ProductType`) with scalar-only selection and no further relations. `cursor` on scoped models is checked: the cursor row must exist in the store (else `StoreScopeError`).
- Consumes: Plan 1 `scopedDb`, `STORE_SCOPED_MODELS`, `StoreScopeError`, `makeStores`.

- [ ] **Step 1: Write the failing tests**

```ts
it("database refuses a product image pointing at another store's product", async () => {
  const [a, b] = await makeStores(2);
  const pb = await makeProduct(b.id);                       // factory added in this task
  await expect(unscopedDb.productImage.create({ data: { storeId: a.id, productId: pb.id, url: "x", sortOrder: 0 } }))
    .rejects.toThrow();                                     // FK violation (P2003)
});
it.each(["storeCity", "offerTarget", "productCategory", "orderItem"])("composite FK on %s", async (model) => { /* same pattern per child */ });
it("scoped include into a platform model is refused", async () => {
  const [a] = await makeStores(1);
  await expect(scopedDb(a.id).product.findMany({ include: { productType: { include: { products: true } } } })).rejects.toThrow(StoreScopeError);
});
it("scoped include into scoped children works", async () => {
  const [a] = await makeStores(1); const p = await makeProduct(a.id, { images: 2 });
  const got = await scopedDb(a.id).product.findFirst({ where: { id: p.id }, include: { images: true } });
  expect(got!.images).toHaveLength(2);
});
it("reference model scalar select via include is allowed", async () => {
  const [a] = await makeStores(1); await makeProduct(a.id);
  const got = await scopedDb(a.id).product.findFirst({ include: { productType: { select: { key: true, nameAr: true } } } });
  expect(got!.productType.key).toBeTruthy();
});
it("cursor from another store is refused", async () => {
  const [a, b] = await makeStores(2); const pb = await makeProduct(b.id);
  await expect(scopedDb(a.id).product.findMany({ cursor: { id: pb.id }, take: 5 })).rejects.toThrow(StoreScopeError);
});
it("offer CHECK: percent offer must have percentOff only", async () => { /* raw insert with both set → rejects */ });
it("attribute keys unique per type at platform level and per store", async () => { /* duplicate (type,key,null) rejects; same key for two stores allowed */ });
```

- [ ] **Step 2:** `npm test -- composite-fks scoped` → FAIL.
- [ ] **Step 3:** Change the schema and write the migration (Prisma-generated plus raw SQL for the partial indexes and CHECK). Migrate data from `_CategoryToProduct` into `ProductCategory` in the same migration (there is no production catalog data yet, but write it correctly).
- [ ] **Step 4:** Extend `scopedDb` traversal and cursor checks.
- [ ] **Step 5:** `npm test` → all PASS (Plan 1 tests included); `npx prisma migrate diff` clean.
- [ ] **Step 6: Commit** `feat: enforce same-store links with composite foreign keys and scoped traversal rules`

---

### Task 2: Store settings service and dashboard settings hub

**Files:**
- Create: `server/stores/settings.ts`, `app/(dashboard)/d/(app)/more/settings/page.tsx`, `components/dashboard/settings/settings-list.tsx`
- Modify: `app/(dashboard)/d/(app)/more/page.tsx` (link to Settings), `messages/*.json`
- Test: `tests/unit/stores/settings.test.ts`

**Interfaces:**
- Produces: `getStoreSettings(storeId: string): Promise<StoreSettings>` (all editable Store fields + currency info + country iso), and the shared update helper `updateStore(actorId: string, storeId: string, patch: StorePatch, ip?: string): Promise<void>` — validates with Zod (`storePatchSchema`, strict: unknown keys rejected), writes `unscopedDb.store.update({ where: { id: storeId } })`, audits `store.settings_updated` with `before`/`after` of changed keys only. `slug`, `status`, `planId`, `countryId`, `currencyId` are NOT patchable.
- Settings hub (owner only; staff get `notFound()`): list items Identity, Contact & social, Delivery & cities, Staff (owner only), each a 44px+ row linking via `sectionPath("dashboard", "/more/settings/<x>")`.

- [ ] **Step 1: Write the failing tests**

```ts
it("updates only allowed fields and audits the diff", async () => {
  const [s] = await makeStores(1);
  await updateStore(ownerOf(s), s.id, { descriptionAr: "أحذية بجودة عالية" }, "1.2.3.4");
  expect((await getStoreSettings(s.id)).descriptionAr).toBe("أحذية بجودة عالية");
  const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "store.settings_updated", storeId: s.id } });
  expect(log.after).toEqual({ descriptionAr: "أحذية بجودة عالية" });
  expect(log.ipHash).not.toBeNull();
});
it("rejects slug/status/plan changes and unknown keys", async () => {
  const [s] = await makeStores(1);
  for (const bad of [{ slug: "x" }, { status: "active" }, { planId: "p" }, { foo: 1 }])
    await expect(updateStore(ownerOf(s), s.id, bad as never)).rejects.toThrow();
});
```

- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: store settings service and dashboard settings hub`

---

### Task 3: Image storage and upload pipeline

**Files:**
- Create: `server/storage/storage.ts`, `server/storage/drivers/{s3,memory,local}.ts`, `server/images/process.ts`, `app/(dashboard)/d/(app)/upload-action.ts`, `components/upload/image-picker.tsx`, `lib/client-resize.ts`
- Modify: `server/env.ts`, `.env.example`, `docs/deploy-vercel.md` (R2 setup section), `next.config.ts` (`images.remotePatterns` for the public base URL; server action body limit `5mb`)
- Test: `tests/unit/images/process.test.ts`, `tests/unit/storage/storage.test.ts`, `tests/unit/upload-action.test.ts`

**Interfaces:**
- Produces env: `STORAGE_DRIVER` = `s3` | `local` | `memory` (default `local` in development, `memory` in tests, required `s3` in production), `S3_ENDPOINT`, `S3_REGION` (default `auto`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` (all required when driver is `s3`).
- Produces: `putObject(key: string, body: Buffer, contentType: string): Promise<{ url: string }>`, `deleteObject(key: string): Promise<void>`; keys are always `stores/{storeId}/{kind}/{cuid}.webp` where `kind` ∈ `logo | cover | product | category | banner`.
- Produces: `processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number }>` — rejects non-images and >4 MB input (`ImageError("too_large" | "not_image" | "too_small")`); logo → 512×512 cover-crop; cover/banner → max 1600×900; product/category → max 1200×1200 (fit inside); WebP quality 82; EXIF stripped; auto-rotated.
- Produces: `uploadStoreImage(formData: FormData): Promise<{ ok: true; url: string } | { ok: false; error: ImageErrorCode }>` server action — `requireStoreAccess()`, reads `kind` + `file`, rate-limited 30/10 min per store, processes, stores, audits `store.image_uploaded`. Store id from session only.
- Produces client: `downsizeImage(file: File, maxEdge = 2000): Promise<Blob>` (canvas, JPEG 0.9; passes small files through); `<ImagePicker kind name label currentUrl onUploaded />` (camera or gallery, preview, progress, translated errors, 44px targets).

- [ ] **Step 1: Write the failing tests**

```ts
it("re-encodes to webp and crops logos square", async () => {
  const jpg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#8E1F35" } }).jpeg().toBuffer();
  const out = await processImage(jpg, "logo");
  expect(out.width).toBe(512); expect(out.height).toBe(512);
  expect((await sharp(out.data).metadata()).format).toBe("webp");
});
it("rejects non-images and oversize input", async () => {
  await expect(processImage(Buffer.from("not an image"), "logo")).rejects.toMatchObject({ code: "not_image" });
  await expect(processImage(Buffer.alloc(4 * 1024 * 1024 + 1), "cover")).rejects.toMatchObject({ code: "too_large" });
});
it("strips EXIF metadata", async () => { /* jpeg with exif → output metadata.exif undefined */ });
it("memory driver stores under the store prefix", async () => {
  const { url } = await putObject("stores/s1/logo/a.webp", Buffer.from("x"), "image/webp");
  expect(url).toMatch(/stores\/s1\/logo\/a\.webp$/);
});
it("upload action uses the session store, never a form field", async () => {
  // call with formData containing storeId of store B while signed in as A's owner → key starts with stores/A/
});
it("s3 driver config requires all S3_* vars in production", () => { /* parseEnv throws naming the missing var */ });
```

- [ ] **Step 2:** FAIL → **Step 3:** implement (S3 driver via `@aws-sdk/client-s3` `PutObjectCommand`/`DeleteObjectCommand` with `forcePathStyle: true`; local driver writes to `.uploads/` (git-ignored) served by a dev-only route `app/api/dev-uploads/[...key]/route.ts` returning 404 in production) → **Step 4:** PASS.
- [ ] **Step 5:** Docs: add "Image storage (Cloudflare R2)" to `docs/deploy-vercel.md` for a non-developer: create R2 bucket `matjari-images`, enable public access (r2.dev URL or custom domain later), create an API token with Object Read & Write on that bucket, and the six Vercel variables (Production only for the keys).
- [ ] **Step 6: Commit** `feat: image storage (R2/S3, local, memory) and webp upload pipeline`

---

### Task 4: Store identity settings (names, description, logo, cover, colours, language)

**Files:**
- Create: `server/lib/color.ts`, `app/(dashboard)/d/(app)/more/settings/identity/page.tsx`, `components/dashboard/settings/identity-form.tsx`, `components/dashboard/settings/color-picker.tsx`
- Modify: `app/(dashboard)/d/(app)/more/settings/actions.ts`, `messages/*.json`
- Test: `tests/unit/lib/color.test.ts`, `tests/unit/stores/identity.test.ts`

**Interfaces:**
- Produces: `BRAND_PRESETS` (8 presets: name key + hex; include pomegranate `#8E1F35`, navy `#1E3A5F`, olive `#4F6B2C`, teal `#0F5C55`, plum `#5B2A86`, terracotta `#B4532A`, charcoal `#2B2B2B`, rose `#A8325E`).
- Produces: `deriveBrandPalette(hex: string): { light: { brand: string; onBrand: string }; dark: { brand: string; onBrand: string } }` — `onBrand` is `#FFFFFF` or `#1A1A1A`, whichever gives ≥4.5:1; if neither reaches 4.5:1 the brand is darkened (light) / lightened (dark) in HSL steps of 4% until one does. Dark-mode `brand` must also have ≥3:1 against the neutral dark background `#141414`.
- Produces: `saveIdentity(formData)` action (owner only): `nameAr` 1–80, `nameEn` ≤80, `descriptionAr/En` ≤500, `logoUrl`/`coverUrl` must start with the configured public base URL + `stores/{storeId}/` (rejects foreign URLs), `primaryColor` `#RRGGBB`, `defaultLocale` `ar|en`; calls `updateStore`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([["#8E1F35", "#FFFFFF"], ["#FFF6A0", "#1A1A1A"], ["#111111", "#FFFFFF"]])("onBrand for %s", (hex, on) => {
  expect(deriveBrandPalette(hex).light.onBrand).toBe(on);
});
it("every preset and edge colour meets contrast in both themes", () => {
  for (const hex of [...BRAND_PRESETS.map(p => p.hex), "#FFFFFF", "#000000", "#777777", "#FFF6A0"]) {
    const p = deriveBrandPalette(hex);
    expect(contrast(p.light.brand, p.light.onBrand)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.dark.brand, p.dark.onBrand)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.dark.brand, "#141414")).toBeGreaterThanOrEqual(3);
  }
});
it("rejects a logo URL outside this store's folder", async () => { /* stores/OTHER/logo/x.webp → error */ });
it("staff cannot save identity", async () => { /* staff member → notFound/forbidden */ });
```

- [ ] **Step 2:** FAIL → **Step 3:** implement; the form shows a live mini-preview (store header in light and dark) using the derived palette.
- [ ] **Step 4:** PASS. **Step 5: Commit** `feat: store identity settings with logo, cover and contrast-safe brand colours`

---

### Task 5: Contact, social links, address and services

**Files:**
- Create: `app/(dashboard)/d/(app)/more/settings/contact/page.tsx`, `components/dashboard/settings/contact-form.tsx`, `components/dashboard/settings/services-editor.tsx`, `server/lib/social.ts`
- Test: `tests/unit/lib/social.test.ts`, `tests/unit/stores/contact.test.ts`

**Interfaces:**
- Produces: `normalizeSocialLink(network: "instagram" | "facebook" | "tiktok" | "snapchat" | "x" | "website", input: string): string | null` — accepts a handle (`@shoes.ali`, `shoes.ali`) or a URL on that network's domains, returns the canonical `https://` URL; `website` accepts any `https://`/`http://` URL with a public hostname (no IPs, no `localhost`); rejects `javascript:` and others.
- Produces: `saveContact(formData)` (owner only): `contactPhone` and `whatsappNumber` via `normalizePhone(…, store country)`, `email` (Zod email), `addressAr/En` ≤200, `mapUrl` (must be a Google Maps or OpenStreetMap `https` URL), `socialLinks` (object of normalized URLs), `services` (≤12 items, each `{ ar: 1–60, en?: ≤60 }`).
- Ruling (recorded): automatic profile import from Instagram/Facebook (spec section 11, "prefill from public link preview") is **deferred**: Meta pages show a login wall to servers, so the preview is usually empty, and fetching arbitrary URLs server-side adds request-forgery risk. Owners paste links and type details; Phase 2 keeps the official "Connect Instagram/Facebook" login.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ["instagram", "@shoes.ali", "https://instagram.com/shoes.ali"],
  ["instagram", "https://www.instagram.com/shoes.ali/?hl=ar", "https://instagram.com/shoes.ali"],
  ["facebook", "facebook.com/ShoesAli", "https://facebook.com/ShoesAli"],
  ["website", "https://shoesali.com", "https://shoesali.com/"],
])("%s %s", (n, input, out) => expect(normalizeSocialLink(n as never, input)).toBe(out));
it.each([["instagram", "https://evil.com/x"], ["website", "javascript:alert(1)"], ["website", "http://127.0.0.1"], ["website", "http://localhost:3000"]])
  ("rejects %s %s", (n, input) => expect(normalizeSocialLink(n as never, input)).toBeNull());
it("normalizes Syrian WhatsApp numbers and caps services at 12", async () => { /* … */ });
```

- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS. **Step 5: Commit** `feat: contact, social links, address and services settings`

---

### Task 6: Delivery methods and city fees

**Files:**
- Create: `server/stores/delivery.ts`, `app/(dashboard)/d/(app)/more/settings/delivery/page.tsx`, `components/dashboard/settings/delivery-editor.tsx`
- Test: `tests/unit/stores/delivery.test.ts`

**Interfaces:**
- Produces: `getDeliverySettings(storeId: string): Promise<{ methods: Array<DeliveryMethod & { cities: Array<{ cityId: string; feeMinor: number }> }>; cities: City[]; currency: CurrencyInfo }>` (cities = enabled cities of the store's country).
- Produces: `saveDeliveryMethod(actorId, storeId, input: { id?: string; type: "pickup" | "store_delivery" | "courier"; nameAr: string; nameEn?: string; active: boolean; cities: Array<{ cityId: string; fee: string }> }, ip?)` — all writes in one transaction through `scopedDb(storeId)`; `fee` parsed with `parseMoneyInput(fee, currency.decimals)` after stripping the currency symbol and whitespace (`DeliveryError("fee_invalid", cityId)`); `cityId` must be an enabled city of the store's country (`city_invalid`); pickup has no cities; replaces the method's `StoreCity` rows; audits `store.delivery_updated`.
- Methods are never deleted (orders reference them in Plan 3): "remove" sets `active=false`.
- Defaults created at approval time are NOT added; the editor starts with a "Pickup from store" suggestion the owner can enable with one tap.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([["5,000", 5000], ["٥٠٠٠", 5000], ["5000 ل.س", 5000], [" 5000 ", 5000]])("SYP fee %s", async (input, minor) => { /* expect stored feeMinor === minor */ });
it.each(["5,0", "abc", "-100"])("rejects fee %s", async (input) => { /* fee_invalid */ });
it("refuses a city outside the store's country and a delivery method of another store", async () => { /* city_invalid; id of store B → not found */ });
it("deactivating keeps the row", async () => { /* active=false, row still present */ });
```

- [ ] **Step 2:** FAIL → **Step 3:** implement (editor: one card per method type, toggle, per-city fee inputs with "same fee for all" helper, sticky save bar on phones) → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: delivery methods with per-city fees`

---

### Task 7: Staff accounts within the plan limit

**Files:**
- Create: `server/stores/staff.ts`, `app/(dashboard)/d/(app)/more/settings/staff/page.tsx`, `components/dashboard/settings/staff-list.tsx`
- Modify: `server/auth/guards.ts` (no API change; staff role checks used), `components/dashboard/nav-items.ts` (Settings visibility)
- Test: `tests/unit/stores/staff.test.ts`, `tests/e2e/store-settings.spec.ts` (staff part)

**Interfaces:**
- Produces: `listStaff(storeId)`, `addStaff(actorId, storeId, input: { name: string; identifier: string; countryIso: string }, ip?): Promise<{ user: User; tempPassword: string }>` — owner only; counts members (owner included) against `getStaffLimit(storeId)` (+ `extra_staff_accounts` add-on raises the limit to 5); if the identifier belongs to an existing user, adds that user as staff without changing their password (`tempPassword` empty, UI says "they sign in with their existing password"); else creates the user with a 10-char temp password (same alphabet as support reset) and `mustChangePassword: true`. Errors: `StaffError("limit_reached" | "already_member" | "invalid_identifier")`. Audits `store.staff_added`.
- Produces: `removeStaff(actorId, storeId, userId, ip?)` — owner only, cannot remove the owner, deletes the membership and that user's sessions for this store context (all sessions if they have no other membership); audits `store.staff_removed`.
- Staff (role `staff`) can open Products, Categories, Offers and Orders (later plans) but no store settings (spec section 5): every settings page and action is owner-only (`notFound()` for staff), and the Settings entry is hidden for staff.
- `getStaffLimit` changes: base = plan `staffLimit`; `extra_staff_accounts` enabled → `max(base, 5)`.

- [ ] **Step 1: Write the failing tests**

```ts
it("default plan: owner only, adding staff is refused", async () => {
  const [s] = await makeStores(1);
  await expect(addStaff(ownerOf(s), s.id, { name: "سامر", identifier: "0933111222", countryIso: "SY" })).rejects.toMatchObject({ code: "limit_reached" });
});
it("with the add-on: staff created with a temp password and forced change", async () => {
  const [s] = await makeStores(1); await enableFeature(s.id, "extra_staff_accounts");
  const { user, tempPassword } = await addStaff(ownerOf(s), s.id, { name: "سامر", identifier: "0933111222", countryIso: "SY" });
  expect(tempPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
  expect(user.mustChangePassword).toBe(true);
});
it("staff cannot add staff or open identity settings", async () => { /* forbidden */ });
it("owner cannot be removed", async () => { /* error */ });
```

- [ ] **Step 2:** FAIL → **Step 3:** implement (the temp password is shown once in a dialog with a copy button and a WhatsApp share link to the staff phone) → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: staff accounts within the plan's staff limit`

---

### Task 8: Share card on dashboard home

**Files:**
- Modify: `app/(dashboard)/d/(app)/page.tsx`; Create: `components/dashboard/share-card.tsx`
- Test: `tests/unit/dashboard/share.test.ts`

**Interfaces:**
- Produces: share card under the store-link card: **Copy link** (clipboard + "Copied" toast), **Share on WhatsApp** (`https://wa.me/?text=` + translated message + `storeUrl(slug)`), **QR code** (SVG via `uqr`, downloadable as PNG via canvas, with store name under it). Uses `storeUrl` so preview mode links are correct.

- [ ] **Step 1:** Test the WhatsApp share URL builder `buildShareText(locale, storeName, url)` (encoding, both languages) and that the QR SVG contains the store URL data (decode not required; assert `uqr` called with `storeUrl`). **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat: share card with copy, WhatsApp and QR code`

---

### Task 9: Storefront branding and store info page

**Files:**
- Create: `app/(storefront)/s/[slug]/layout.tsx`, `app/(storefront)/s/[slug]/info/page.tsx`, `components/storefront/store-header.tsx`, `components/storefront/store-footer.tsx`, `components/storefront/contact-buttons.tsx`
- Modify: `app/(storefront)/s/[slug]/page.tsx`, `server/stores/lookup.ts` (public projection)
- Test: `tests/unit/stores/public-store.test.ts`, `tests/e2e/store-settings.spec.ts`

**Interfaces:**
- Produces: `getPublicStore(slug): Promise<{ state: "active"; store: PublicStore } | …>` — `PublicStore` exposes only public fields (names, descriptions, logo, cover, palette from `deriveBrandPalette(primaryColor ?? "#2B2B2B")`, contact phone, WhatsApp, email, address, map URL, social links, services, default locale, `hasInfoPage = hasFeature(store_info_page)`); never member, plan or request data.
- Storefront layout: header with cover (or brand-colour band when no cover), logo (or letter circle in brand colour), name, short description; CSS variables `--store-brand`/`--store-on-brand` set from the palette for light and dark; footer with "Powered by Matjari" unless `remove_matjari_branding`, and an "About the store" link when `hasInfoPage`.
- Info page (`/info`, 404 when the feature is off): about, services list, address + "Open in maps", social icons (inline SVG, `aria-label`), contact buttons (Call, WhatsApp with a prefilled greeting) — each only when the field is set.

- [ ] **Step 1: Write the failing tests** — unit: `getPublicStore` never returns `requestNote`, `planId`, `members`, `rejectionReason`; palette present. E2E (both suites): owner sets name/description, picks a preset colour, uploads a logo (fixture image), adds WhatsApp and Instagram, enables Pickup and Delivery for دمشق with fee 5000; storefront shows the logo, the description and brand colour band; `/info` shows WhatsApp and Instagram links; dark mode text readable (assert computed contrast via a helper).
- [ ] **Step 2–4:** FAIL → implement → PASS (`npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`).
- [ ] **Step 5: Commit** `feat: storefront branding from store settings and store info page`

---

## Done when

- Full chain green in both e2e suites.
- On the live preview (after the owner adds the R2 variables): an owner can brand their store, add contact details and delivery fees from a phone, share the link by WhatsApp or QR, and customers see the branded storefront and info page.
- Follow-ups doc updated: the isolation item, AttributeDefinition index, `Offer.value` rename and `OfferTarget` cascade marked done; the Instagram import deferral recorded.
