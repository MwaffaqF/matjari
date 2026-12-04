# Plan 1: Foundation and Store Requests — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Matjari app where a shop owner signs up and sends a store request, a platform admin approves it, and the owner reaches an (empty) store dashboard, in Arabic or English, light or dark, on a phone.

**Architecture:** One Next.js App Router project. `proxy.ts` (Next 16's name for middleware) picks the section from the host name (`admin.*`, `my.*`, `{slug}.*`, root) and rewrites to route groups. All business logic lives in `server/`; pages and server actions call it, never Prisma directly. Store-owned data is reached only through `scopedDb(storeId)`.

**Tech Stack:** Next.js 16, React 19, TypeScript (strict), PostgreSQL 16, Prisma 7.10.x, Tailwind CSS 4, shadcn/ui, next-intl 4, next-themes, Zod 4, @node-rs/argon2, libphonenumber-js, Vitest 5, Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-12-04-matjari-platform-design.md`

### The plan series

The spec is split into four plans, each producing working software:

1. **Foundation and store requests** (this plan)
2. Catalog: onboarding steps after approval, store settings, categories, products with images and variants, offers
3. Storefront and orders: storefront pages, cart, one-form checkout, order management, PWA and push
4. Platform admin: stores, accounts, product types, locations, currencies, plans and add-ons screens, audit viewer, impersonation

## Global Constraints

- Node 22, package manager npm, TypeScript `strict: true`.
- Interface languages `ar` (default, `dir="rtl"`) and `en` (`dir="ltr"`); every user-facing string comes from `messages/ar.json` / `messages/en.json`. No hard-coded copy in components.
- Layout uses logical properties only (`ms-/me-/ps-/pe-/start-/end-`); no `ml-/mr-/pl-/pr-/left-/right-` classes. Directional icons flip in RTL.
- Western digits (0–9) in both languages (`numberingSystem: "latn"`).
- Themes: light, dark, system, on all sections.
- Phone-first: every screen is designed and tested at 390×844 first.
- Bilingual content fields are stored as `<field>Ar` (required) and `<field>En` (optional); display falls back to Arabic when English is empty.
- Money is stored as integers in the currency's smallest unit (`*Minor` columns); decimals come from the `Currency` row.
- Pages and server actions never import the Prisma client; they call `server/` functions.
- Store-owned models are only accessed through `scopedDb(storeId)`; `unscopedDb` is used only in platform-admin and cross-store code paths (auth, store lookup by slug, request approval).
- Every admin action and every store-request status change writes an `AuditLog` row.
- Sessions use host-only cookies (no `Domain` attribute), so an admin session is never sent to `my.*` or storefronts and vice versa.
- `ROOT_DOMAIN` env var holds the base domain (`matjari.localhost:3000` in development, placeholder `matjari.app` in production).

## Review Focus

1. **A store owner opening another store's data by changing an ID** (URL or form field): must get "not found", never the data. Pinned in Task 4 and Task 9 tests.
2. **A store link typed in capitals, with Arabic letters, or using a reserved word** (`Admin`, `متجري`, `my`): slug rules reject or normalize it with a clear message. Pinned in Task 3.
3. **Phone typed in local Syrian forms** (`0944 123 456`, `944123456`, `+963 944 123 456`, `00963944123456`): all normalize to the same `+963944123456`, so the same owner can't sign up twice and can log in with any form. Pinned in Task 3 and Task 6.
4. **Pending, rejected or suspended store's link opened by a customer:** shows "coming soon" (pending/rejected) or "temporarily unavailable" (suspended), never a crash or the dashboard. Pinned in Task 8.
5. **Owner with `mustChangePassword` (after a support reset) trying to reach any dashboard page:** is sent to the change-password screen first. Pinned in Task 6 and Task 9.

---

## File Structure

```
matjari/
├── proxy.ts                         host → section rewrite
├── app/
│   ├── layout.tsx                   <html lang dir>, fonts, providers
│   ├── (marketing)/m/page.tsx       root-domain landing: "Create your store"
│   ├── (admin)/a/…                  admin login, requests queue
│   ├── (dashboard)/d/…              owner signup, login, request status, dashboard home
│   └── (storefront)/s/[slug]/…      storefront shell + status pages
├── components/
│   ├── ui/                          shadcn components
│   ├── locale-switch.tsx
│   ├── theme-toggle.tsx
│   └── dashboard/bottom-nav.tsx, side-nav.tsx
├── i18n/request.ts                  next-intl config (cookie locale)
├── messages/ar.json, en.json
├── server/
│   ├── env.ts
│   ├── db/client.ts                 unscopedDb, scopedDb, STORE_SCOPED_MODELS
│   ├── routing/resolve-section.ts
│   ├── lib/money.ts, phone.ts, slug.ts, localized.ts
│   ├── auth/password.ts, session.ts, identifier.ts, signup.ts, guards.ts, reset.ts
│   ├── features/features.ts
│   ├── audit/audit.ts
│   └── stores/requests.ts, lookup.ts
├── prisma/schema.prisma, seed.ts, migrations/
├── tests/
│   ├── setup/db.ts                  resets test DB, truncates between tests
│   ├── unit/…                       Vitest
│   └── e2e/…                        Playwright
├── docker-compose.yml               postgres:16 for dev and test
└── .env.example
```

---

### Task 1: Project scaffold, tooling and dev database

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `app/globals.css`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md`, `server/env.ts`, `tests/unit/env.test.ts`

**Interfaces:**
- Produces: `env` object from `server/env.ts` with `DATABASE_URL: string`, `ROOT_DOMAIN: string`, `NODE_ENV`; parsed with Zod, throws at startup on missing values.
- Produces npm scripts used by every later task: `dev`, `build`, `lint`, `typecheck`, `test` (Vitest), `test:e2e` (Playwright), `db:migrate`, `db:reset`, `db:seed`.

- [ ] **Step 1:** Scaffold with `create-next-app` (TypeScript, App Router, Tailwind 4, ESLint, no `src/` dir, import alias `@/*`). Pin `@playwright/test@1.63.0` (matches the preinstalled browser), add `vitest`, `zod`.
- [ ] **Step 2:** Add `docker-compose.yml` with `postgres:16` exposing 5432, databases `matjari` and `matjari_test`; `.env.example` with `DATABASE_URL`, `TEST_DATABASE_URL`, `ROOT_DOMAIN=matjari.localhost:3000`.
- [ ] **Step 3: Write the failing test** `tests/unit/env.test.ts`

```ts
it("throws when ROOT_DOMAIN is missing", () => {
  expect(() => parseEnv({ DATABASE_URL: "postgres://x", NODE_ENV: "test" })).toThrow(/ROOT_DOMAIN/);
});
it("parses a valid environment", () => {
  expect(parseEnv({ DATABASE_URL: "postgres://x", ROOT_DOMAIN: "matjari.localhost:3000", NODE_ENV: "test" }).ROOT_DOMAIN)
    .toBe("matjari.localhost:3000");
});
```

- [ ] **Step 4:** Run `npm test -- env` → FAIL (`parseEnv` not defined).
- [ ] **Step 5:** Implement `parseEnv(source: Record<string, string | undefined>): Env` and `export const env = parseEnv(process.env)` in `server/env.ts`.
- [ ] **Step 6:** Run `npm test -- env` → PASS. Run `npm run lint && npm run typecheck && npm run build` → all succeed.
- [ ] **Step 7:** README: how to start Postgres (`docker compose up -d`), copy `.env.example`, run migrations, seed, `npm run dev`, and open `http://my.matjari.localhost:3000` (`*.localhost` resolves to 127.0.0.1 in modern browsers).
- [ ] **Step 8: Commit** `chore: scaffold Next.js project with tooling and dev database`

---

### Task 2: Database schema, migration and seed

**Files:**
- Create: `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts`, `tests/setup/db.ts`, `tests/unit/seed.test.ts`

**Interfaces:**
- Produces: the Prisma schema for **all** entities in spec section 6, so later plans add behavior, not tables. Names later tasks rely on:
  - `User { id, name, email?, phone?, passwordHash, platformRole: PlatformRole (none|support|admin), mustChangePassword Boolean @default(false), locale String @default("ar"), theme String @default("system"), deactivatedAt? }` with `email` and `phone` each `@unique`.
  - `Session { id (sha256 of token, hex), userId, expiresAt }`.
  - `Store { id, slug @unique, status: StoreStatus (pending|active|rejected|suspended), nameAr, nameEn?, descriptionAr?, descriptionEn?, businessType, requestNote?, rejectionReason?, suspendedReason?, countryId, currencyId, planId, defaultLocale @default("ar"), logoUrl?, coverUrl?, primaryColor?, accentColor?, contactPhone?, whatsappNumber?, email?, addressAr?, addressEn?, mapUrl?, socialLinks Json @default("{}"), services Json @default("[]"), nextOrderNumber Int @default(1001), approvedAt?, approvedById? }`.
  - `StoreMember { userId, storeId, role: MemberRole (owner|staff) }`, unique `(userId, storeId)`.
  - `Currency { id, code @unique, nameAr, nameEn, symbolAr, symbolEn, decimals Int, symbolPosition (before|after), enabled }`; `Country { id, isoCode @unique, nameAr, nameEn, phoneCode, enabled }` with many-to-many `currencies`; `City { id, countryId, nameAr, nameEn, enabled, sortOrder }`.
  - `Plan { id, key @unique, nameAr, nameEn, features String[], staffLimit Int, isDefault Boolean }`; `AddOn { id, featureKey @unique, nameAr, nameEn }`; `StoreFeature { storeId, featureKey, enabled, enabledById, enabledAt, expiresAt? }`, unique `(storeId, featureKey)`.
  - `ProductType`, `AttributeDefinition` (with optional `storeId` for store custom attributes), `Category`, `Product`, `ProductImage`, `ProductVariant`, `Offer`, `OfferTarget`, `DeliveryMethod`, `StoreCity` (fee per city per delivery method: `deliveryMethodId, cityId, feeMinor`), `Order`, `OrderItem`, `OrderStatusChange`, `AuditLog { id, actorId?, storeId?, action, targetType, targetId?, before Json?, after Json?, ipHash?, createdAt }` — fields as listed in spec section 6, money as `*Minor Int`, bilingual as `*Ar/*En`, every store-owned model has `storeId` with an index.
  - `PlatformSetting { key @id, value Json }`.
- Produces `resetTestDb(): Promise<void>` and `truncateAll(): Promise<void>` in `tests/setup/db.ts`, wired as Vitest `globalSetup` (migrate reset on `TEST_DATABASE_URL`) and `beforeEach` (truncate) for DB tests.
- Produces `seed(db): Promise<void>` exported from `prisma/seed.ts`.

- [ ] **Step 1: Write the failing test** `tests/unit/seed.test.ts`

```ts
it("seeds currencies, Syria, governorates, default plan, product types and an admin", async () => {
  await seed(unscopedDb);
  const codes = (await unscopedDb.currency.findMany()).map(c => c.code).sort();
  expect(codes).toEqual(["SYP", "USD"]);
  const syria = await unscopedDb.country.findUniqueOrThrow({ where: { isoCode: "SY" }, include: { currencies: true } });
  expect(syria.phoneCode).toBe("963");
  expect(syria.currencies.map(c => c.code).sort()).toEqual(["SYP", "USD"]);
  expect(await unscopedDb.city.count({ where: { countryId: syria.id } })).toBe(14);
  expect(await unscopedDb.city.findFirst({ where: { nameAr: "دمشق", nameEn: "Damascus" } })).not.toBeNull();
  const plan = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });
  expect(plan.staffLimit).toBe(1);
  expect(plan.features.sort()).toEqual(["offers", "store_info_page"]);
  expect((await unscopedDb.productType.findMany()).map(t => t.nameEn).sort())
    .toEqual(["Accessories", "Clothing", "Cosmetics", "Electronics", "Food & Groceries", "General", "Shoes"]);
  expect(await unscopedDb.user.count({ where: { platformRole: "admin" } })).toBe(1);
});
it("is idempotent", async () => {
  await seed(unscopedDb); await seed(unscopedDb);
  expect(await unscopedDb.city.count()).toBe(14);
});
```

- [ ] **Step 2:** Run `npm test -- seed` → FAIL.
- [ ] **Step 3:** Write the schema and the first migration (`npm run db:migrate -- --name init`).
- [ ] **Step 4:** Implement `seed(db)` with upserts:
  - Currencies: `SYP` (ليرة سورية / Syrian Pound, symbols `ل.س` / `SYP`, decimals 0, after), `USD` (دولار أمريكي / US Dollar, `$` / `$`, decimals 2, before). Decimals are editable later by the admin.
  - Country Syria (`SY`, سوريا / Syria, phoneCode `963`) allowing both currencies; the 14 governorates from spec Appendix A as cities, in that order.
  - Default plan `key: "default"`, names `الخطة الأساسية` / `Basic`, features `["offers","store_info_page"]`, `staffLimit: 1`, `isDefault: true`. Add-ons: `extra_staff_accounts`, `remove_matjari_branding`, `custom_domain`, `whatsapp_order_notifications`, `advanced_analytics`.
  - Seven product types with attributes: Shoes (size: select variant, color: color variant, material: text), Clothing (size: select variant, color: color variant, material: text), Electronics (brand: text, model: text, warranty: text), Food & Groceries (weight: text, expiry info: text), Cosmetics (brand: text, volume: text), Accessories (color: color variant, material: text), General (none).
  - Admin user from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` env (`platformRole: admin`). Password hashing comes from Task 6; until then the seed imports `hashPassword` from `server/auth/password.ts`, so implement that one function here (Argon2id via `@node-rs/argon2`).
  - Platform setting `supportWhatsapp` = `""`.
- [ ] **Step 5:** Run `npm test -- seed` → PASS.
- [ ] **Step 6: Commit** `feat: add database schema, migration and seed data`

---

### Task 3: Shared value helpers (money, phone, slug, localized text)

**Files:**
- Create: `server/lib/money.ts`, `server/lib/phone.ts`, `server/lib/slug.ts`, `server/lib/localized.ts`, `tests/unit/lib/*.test.ts`

**Interfaces:**
- Produces:
  - `formatMoney(minor: number, currency: { decimals: number; symbolAr: string; symbolEn: string; symbolPosition: "before" | "after" }, locale: "ar" | "en"): string`
  - `parseMoneyInput(input: string, decimals: number): number | null` (to minor units; accepts `1,500.5` and Arabic-Indic digits `١٥٠٠`; rejects more decimals than allowed)
  - `normalizePhone(input: string, countryIso: string): string | null` → E.164
  - `validateSlug(input: string): { ok: true; slug: string } | { ok: false; reason: "length" | "format" | "reserved" }`
  - `RESERVED_SLUGS: readonly string[]`
  - `localized(ar: string, en: string | null | undefined, locale: "ar" | "en"): string`

- [ ] **Step 1: Write the failing tests**

```ts
// money
const SYP = { decimals: 0, symbolAr: "ل.س", symbolEn: "SYP", symbolPosition: "after" as const };
const USD = { decimals: 2, symbolAr: "$", symbolEn: "$", symbolPosition: "before" as const };
expect(formatMoney(150000, SYP, "ar")).toBe("150,000 ل.س");
expect(formatMoney(150000, SYP, "en")).toBe("150,000 SYP");
expect(formatMoney(1999, USD, "en")).toBe("$19.99");
expect(formatMoney(1999, USD, "ar")).toBe("$19.99");
expect(parseMoneyInput("1,500.5", 2)).toBe(150050);
expect(parseMoneyInput("١٥٠٠", 0)).toBe(1500);
expect(parseMoneyInput("10.123", 2)).toBeNull();
expect(parseMoneyInput("abc", 2)).toBeNull();
// phone (Review Focus 3)
for (const v of ["0944 123 456", "944123456", "+963 944 123 456", "00963944123456", "٠٩٤٤١٢٣٤٥٦"])
  expect(normalizePhone(v, "SY")).toBe("+963944123456");
expect(normalizePhone("123", "SY")).toBeNull();
// slug (Review Focus 2)
expect(validateSlug("Shoes-Ali")).toEqual({ ok: true, slug: "shoes-ali" });
expect(validateSlug("  shoes ali ")).toEqual({ ok: false, reason: "format" });
expect(validateSlug("متجري")).toEqual({ ok: false, reason: "format" });
expect(validateSlug("ab")).toEqual({ ok: false, reason: "length" });
expect(validateSlug("-shop")).toEqual({ ok: false, reason: "format" });
expect(validateSlug("Admin")).toEqual({ ok: false, reason: "reserved" });
// localized
expect(localized("حذاء", "", "en")).toBe("حذاء");
expect(localized("حذاء", "Shoe", "en")).toBe("Shoe");
```

- [ ] **Step 2:** Run `npm test -- lib` → FAIL.
- [ ] **Step 3:** Implement. Slug rules: trim and lowercase, 3–40 chars, `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`, no `--`. `RESERVED_SLUGS`: `admin, my, www, api, app, mail, static, assets, help, support, blog, matjari, store, shop, dashboard, login, signup`. Money uses `Intl.NumberFormat("en-US", { numberingSystem: "latn" })` grouping in both locales, then places the locale's symbol. Phone uses `libphonenumber-js` after converting Arabic-Indic digits and a leading `00` to `+`.
- [ ] **Step 4:** Run `npm test -- lib` → PASS.
- [ ] **Step 5: Commit** `feat: add money, phone, slug and localized text helpers`

---

### Task 4: Store-scoped data access

**Files:**
- Create: `server/db/client.ts`, `tests/unit/db/scoped.test.ts`

**Interfaces:**
- Produces:
  - `unscopedDb: PrismaClient` — for platform admin, auth and store lookup only.
  - `scopedDb(storeId: string): ScopedDb` — a `$extends` client that, for every model in `STORE_SCOPED_MODELS`, adds `storeId` to `where` on find/count/update/delete/aggregate/groupBy, sets `storeId` on create/createMany/upsert, and throws `StoreScopeError` if a caller passes a different `storeId`.
  - `STORE_SCOPED_MODELS = ["StoreMember","Category","Product","ProductImage","ProductVariant","Offer","OfferTarget","DeliveryMethod","StoreCity","Order","OrderItem","OrderStatusChange","StoreFeature"] as const`.
  - `type ScopedDb`.
  - `findUnique`/`findUniqueOrThrow` on scoped models are rewritten to `findFirst`/`findFirstOrThrow` with the `storeId` filter.

- [ ] **Step 1: Write the failing tests** (Review Focus 1)

```ts
it("never returns another store's rows", async () => {
  const [a, b] = await makeStores(2);             // test helper creating two active stores
  const cat = await scopedDb(b.id).category.create({ data: { nameAr: "أحذية", sortOrder: 0 } });
  expect(await scopedDb(a.id).category.findMany()).toEqual([]);
  expect(await scopedDb(a.id).category.findUnique({ where: { id: cat.id } })).toBeNull();
  expect(await scopedDb(a.id).category.count()).toBe(0);
});
it("cannot update or delete another store's rows", async () => {
  const [a, b] = await makeStores(2);
  const cat = await scopedDb(b.id).category.create({ data: { nameAr: "أحذية", sortOrder: 0 } });
  const res = await scopedDb(a.id).category.updateMany({ where: { id: cat.id }, data: { nameAr: "x" } });
  expect(res.count).toBe(0);
  await expect(scopedDb(a.id).category.delete({ where: { id: cat.id } })).rejects.toThrow();
  expect((await unscopedDb.category.findUniqueOrThrow({ where: { id: cat.id } })).nameAr).toBe("أحذية");
});
it("sets storeId on create and rejects a foreign storeId", async () => {
  const [a, b] = await makeStores(2);
  const cat = await scopedDb(a.id).category.create({ data: { nameAr: "حقائب", sortOrder: 0 } });
  expect(cat.storeId).toBe(a.id);
  await expect(scopedDb(a.id).category.create({ data: { nameAr: "x", sortOrder: 0, storeId: b.id } }))
    .rejects.toThrow(StoreScopeError);
});
```

- [ ] **Step 2:** Run `npm test -- scoped` → FAIL.
- [ ] **Step 3:** Implement with a Prisma `query` extension (`$allModels` + `$allOperations`) checking `STORE_SCOPED_MODELS`. Put `makeStores(n)` in `tests/setup/factories.ts` (creates owner users and active stores using seed currency/country/plan).
- [ ] **Step 4:** Run `npm test -- scoped` → PASS.
- [ ] **Step 5:** Add an ESLint `no-restricted-imports` rule blocking `@/server/db/client` and `@prisma/client` from `app/**` and `components/**`.
- [ ] **Step 6: Commit** `feat: add store-scoped database client with isolation tests`

---

### Task 5: Host routing, i18n, themes and the app shell

**Files:**
- Create: `server/routing/resolve-section.ts`, `proxy.ts`, `i18n/request.ts`, `messages/ar.json`, `messages/en.json`, `app/layout.tsx`, `components/providers.tsx`, `components/locale-switch.tsx`, `components/theme-toggle.tsx`, `app/(marketing)/m/page.tsx`, placeholder `page.tsx` in `app/(admin)/a/`, `app/(dashboard)/d/`, `app/(storefront)/s/[slug]/`, `tests/unit/routing.test.ts`, `tests/e2e/shell.spec.ts`

**Interfaces:**
- Produces:
  - `resolveSection(host: string, pathname: string, rootDomain: string): { section: "admin" | "dashboard" | "marketing"; rewrite: string } | { section: "storefront"; slug: string; rewrite: string }`
  - Route prefixes: admin → `/a`, dashboard → `/d`, storefront → `/s/{slug}`, marketing → `/m`.
  - Locale from cookie `NEXT_LOCALE` (`ar` default); `setLocale(locale)` server action in `components/locale-switch.tsx`.
  - shadcn/ui initialized; font IBM Plex Sans Arabic (weights 400, 500, 700) via `next/font/google`.

- [ ] **Step 1: Write the failing test** `tests/unit/routing.test.ts`

```ts
const R = "matjari.localhost:3000";
expect(resolveSection("admin.matjari.localhost:3000", "/requests", R)).toEqual({ section: "admin", rewrite: "/a/requests" });
expect(resolveSection("my.matjari.localhost:3000", "/", R)).toEqual({ section: "dashboard", rewrite: "/d" });
expect(resolveSection("shoes-ali.matjari.localhost:3000", "/p/1", R)).toEqual({ section: "storefront", slug: "shoes-ali", rewrite: "/s/shoes-ali/p/1" });
expect(resolveSection("SHOES-ALI.matjari.localhost:3000", "/", R)).toMatchObject({ slug: "shoes-ali" });
expect(resolveSection("matjari.localhost:3000", "/", R)).toEqual({ section: "marketing", rewrite: "/m" });
expect(resolveSection("www.matjari.localhost:3000", "/", R)).toEqual({ section: "marketing", rewrite: "/m" });
// path fallbacks for development without subdomains
expect(resolveSection("localhost:3000", "/_admin/requests", "localhost:3000")).toEqual({ section: "admin", rewrite: "/a/requests" });
expect(resolveSection("localhost:3000", "/_dashboard", "localhost:3000")).toEqual({ section: "dashboard", rewrite: "/d" });
expect(resolveSection("localhost:3000", "/_s/shoes-ali", "localhost:3000")).toMatchObject({ section: "storefront", slug: "shoes-ali" });
// direct access to internal prefixes is not allowed
expect(resolveSection("my.matjari.localhost:3000", "/a/requests", R)).toEqual({ section: "dashboard", rewrite: "/d/a/requests" });
```

- [ ] **Step 2:** Run `npm test -- routing` → FAIL.
- [ ] **Step 3:** Implement `resolveSection` and `proxy.ts` (rewrite with `NextResponse.rewrite`, skip `_next`, static files and `/api`). Unknown hosts outside `rootDomain` go to marketing for now (custom domains come in a later plan).
- [ ] **Step 4:** Run `npm test -- routing` → PASS.
- [ ] **Step 5:** Implement the shell: `app/layout.tsx` sets `<html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>`, wraps next-intl and next-themes providers (`attribute="class"`, `defaultTheme="system"`). Marketing page: Matjari name, one-line pitch, "Create your store" button linking to `my.{ROOT_DOMAIN}/signup`, locale switch and theme toggle. Message keys for this task under `common.*` and `marketing.*`.
- [ ] **Step 6: Write the e2e test** `tests/e2e/shell.spec.ts` (viewport 390×844):

```ts
test("defaults to Arabic RTL and switches to English", async ({ page }) => {
  await page.goto("http://matjari.localhost:3000/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});
test("theme toggle switches to dark and persists", async ({ page }) => {
  await page.goto("http://matjari.localhost:3000/");
  await page.getByTestId("theme-toggle").click();
  await page.getByRole("menuitem", { name: /داكن|Dark/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
```

- [ ] **Step 7:** Run `npm run test:e2e -- shell` → PASS (Playwright `webServer` runs `npm run dev`).
- [ ] **Step 8: Commit** `feat: add host-based routing, Arabic/English, light/dark and app shell`

---

### Task 6: Authentication (passwords, sessions, signup, login, forced password change)

**Files:**
- Create/complete: `server/auth/password.ts`, `server/auth/session.ts`, `server/auth/identifier.ts`, `server/auth/signup.ts`, `server/auth/login.ts`, `server/auth/change-password.ts`, `tests/unit/auth/*.test.ts`

**Interfaces:**
- Produces:
  - `hashPassword(plain: string): Promise<string>`, `verifyPassword(hash: string, plain: string): Promise<boolean>` (Argon2id).
  - `createSession(userId: string): Promise<{ token: string; expiresAt: Date }>` — 32 random bytes base32 token; DB stores `sha256(token)` as `Session.id`; 30-day expiry, extended to 30 days when less than 15 days remain.
  - `validateSessionToken(token: string): Promise<{ session: Session; user: User } | null>` — null if expired, missing, or user deactivated.
  - `invalidateSession(sessionId: string)`, `invalidateUserSessions(userId: string)`.
  - `SESSION_COOKIE = "matjari_session"`; cookie: `httpOnly`, `sameSite: "lax"`, `secure` in production, `path: "/"`, no `domain`.
  - `parseIdentifier(input: string, countryIso: string): { kind: "email"; email: string } | { kind: "phone"; phone: string } | null` (emails lowercased; phones via `normalizePhone`).
  - `registerOwner(input: { name: string; identifier: string; password: string; countryIso: string }): Promise<User>` — throws `AuthError("identifier_taken" | "invalid_identifier" | "weak_password")`; password minimum 8 characters.
  - `login(input: { identifier: string; password: string; countryIso: string; requiredRole?: "support" | "admin" }): Promise<{ user: User; token: string; expiresAt: Date }>` — throws `AuthError("invalid_credentials")` for any failure (no hint which part was wrong), including a non-admin logging in on the admin host.
  - `changePassword(userId: string, current: string, next: string): Promise<void>` — clears `mustChangePassword`, invalidates the user's other sessions.
  - Rate limit: `checkRateLimit(key: string, limit: number, windowSec: number): boolean` in `server/lib/rate-limit.ts` (in-memory map is fine for now; interface stays when moved to Redis). Login: 10 per 15 min per identifier; signup: 5 per hour per IP hash.

- [ ] **Step 1: Write the failing tests**

```ts
it("registers with a local Syrian phone and logs in with another format", async () => {
  await registerOwner({ name: "علي", identifier: "0944 123 456", password: "secret123", countryIso: "SY" });
  const { user } = await login({ identifier: "+963944123456", password: "secret123", countryIso: "SY" });
  expect(user.phone).toBe("+963944123456");
});
it("rejects a duplicate phone written differently", async () => {
  await registerOwner({ name: "علي", identifier: "0944123456", password: "secret123", countryIso: "SY" });
  await expect(registerOwner({ name: "x", identifier: "00963944123456", password: "secret123", countryIso: "SY" }))
    .rejects.toMatchObject({ code: "identifier_taken" });
});
it("gives the same error for unknown user and wrong password", async () => {
  await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
  await expect(login({ identifier: "a@x.com", password: "nope1234", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_credentials" });
  await expect(login({ identifier: "b@x.com", password: "secret123", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_credentials" });
});
it("refuses owners on the admin host", async () => {
  await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
  await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: "SY", requiredRole: "support" }))
    .rejects.toMatchObject({ code: "invalid_credentials" });
});
it("expired or deactivated sessions are invalid", async () => { /* create session, move expiresAt to past → null; set deactivatedAt → null */ });
it("changePassword clears mustChangePassword and logs out other sessions", async () => { /* … expect flag false, other token invalid, current token valid */ });
```

- [ ] **Step 2:** Run `npm test -- auth` → FAIL.
- [ ] **Step 3:** Implement the functions above.
- [ ] **Step 4:** Run `npm test -- auth` → PASS.
- [ ] **Step 5: Commit** `feat: add password and session authentication`

---

### Task 7: Guards, feature switches and audit log

**Files:**
- Create: `server/auth/guards.ts`, `server/features/features.ts`, `server/audit/audit.ts`, `server/auth/reset.ts`, `tests/unit/guards.test.ts`, `tests/unit/features.test.ts`, `tests/unit/reset.test.ts`

**Interfaces:**
- Consumes: `validateSessionToken`, `scopedDb`, `unscopedDb`.
- Produces:
  - `getCurrentUser(): Promise<User | null>` (reads the session cookie).
  - `requireUser(opts?: { allowMustChange?: boolean }): Promise<User>` — redirects to `/login` when signed out, to `/change-password` when `mustChangePassword` and not allowed (Review Focus 5).
  - `requirePlatformRole(min: "support" | "admin"): Promise<User>` — `admin` satisfies `support`.
  - `requireStoreAccess(opts?: { roles?: MemberRole[] }): Promise<{ user: User; store: Store; member: StoreMember; db: ScopedDb }>` — current store from cookie `matjari_store` if the user is a member, else their first membership; redirects to `/request` when the store isn't `active`.
  - `FEATURE_KEYS = ["offers","store_info_page","extra_staff_accounts","remove_matjari_branding","custom_domain","whatsapp_order_notifications","advanced_analytics"] as const`; `type FeatureKey`.
  - `getEffectiveFeatures(storeId: string, now?: Date): Promise<Set<FeatureKey>>` = plan features ∪ enabled, unexpired `StoreFeature` rows.
  - `hasFeature(storeId: string, key: FeatureKey, now?: Date): Promise<boolean>`.
  - `getStaffLimit(storeId: string): Promise<number>` — plan `staffLimit`; counts the owner.
  - `recordAudit(entry: { actorId: string | null; storeId?: string; action: string; targetType: string; targetId?: string; before?: unknown; after?: unknown; ip?: string }): Promise<void>` — stores `ipHash = sha256(ip + AUDIT_SALT)`.
  - `resetPasswordBySupport(actorId: string, userId: string): Promise<string>` — requires actor role ≥ support, generates a 10-character temporary password (letters and digits, no look-alikes `0 O 1 l I`), sets `mustChangePassword`, invalidates sessions, audits `user.password_reset`. Returns the temporary password for support to share.

- [ ] **Step 1: Write the failing tests**

```ts
it("default plan gives offers and store_info_page only", async () => {
  const [s] = await makeStores(1);
  expect([...await getEffectiveFeatures(s.id)].sort()).toEqual(["offers", "store_info_page"]);
  expect(await hasFeature(s.id, "remove_matjari_branding")).toBe(false);
  expect(await getStaffLimit(s.id)).toBe(1);
});
it("add-ons count until they expire", async () => {
  const [s] = await makeStores(1);
  await unscopedDb.storeFeature.create({ data: { storeId: s.id, featureKey: "remove_matjari_branding", enabled: true, enabledById: adminId, enabledAt: new Date(), expiresAt: new Date("2027-01-01") } });
  expect(await hasFeature(s.id, "remove_matjari_branding", new Date("2026-12-31"))).toBe(true);
  expect(await hasFeature(s.id, "remove_matjari_branding", new Date("2027-01-02"))).toBe(false);
});
it("support reset sets a temporary password, forces change and audits", async () => {
  const temp = await resetPasswordBySupport(supportId, ownerId);
  expect(temp).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
  const u = await unscopedDb.user.findUniqueOrThrow({ where: { id: ownerId } });
  expect(u.mustChangePassword).toBe(true);
  expect(await unscopedDb.session.count({ where: { userId: ownerId } })).toBe(0);
  expect(await unscopedDb.auditLog.count({ where: { action: "user.password_reset", targetId: ownerId, actorId: supportId } })).toBe(1);
});
it("an owner cannot reset passwords", async () => {
  await expect(resetPasswordBySupport(ownerId, otherOwnerId)).rejects.toThrow();
});
```

Guard redirects are covered end-to-end in Task 9.

- [ ] **Step 2:** Run `npm test -- features reset` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -- features reset` → PASS.
- [ ] **Step 5: Commit** `feat: add access guards, feature switches, audit log and support password reset`

---

### Task 8: Store requests and store lookup

**Files:**
- Create: `server/stores/requests.ts`, `server/stores/lookup.ts`, `tests/unit/stores/requests.test.ts`

**Interfaces:**
- Consumes: `validateSlug`, `recordAudit`, `unscopedDb`.
- Produces:
  - `type StoreRequestInput = { nameAr: string; nameEn?: string; slug: string; countryId: string; currencyId: string; businessType: string; requestNote?: string }` (Zod schema `storeRequestSchema` exported for forms; `businessType` is one of the seeded product type keys or `"other"`).
  - `submitStoreRequest(userId: string, input: StoreRequestInput): Promise<Store>` — creates `Store` (`status: pending`, default plan) and `StoreMember` (`owner`); throws `StoreRequestError("slug_taken" | "slug_invalid" | "currency_not_allowed" | "already_has_pending")`; audits `store.requested`.
  - `resubmitStoreRequest(userId: string, storeId: string, input: StoreRequestInput): Promise<Store>` — only for `rejected` stores owned by the user; sets `pending`, clears `rejectionReason`; audits `store.resubmitted`.
  - `approveStoreRequest(adminId: string, storeId: string): Promise<Store>` — only `pending` → `active`, sets `approvedAt/approvedById`; audits `store.approved`.
  - `rejectStoreRequest(adminId: string, storeId: string, reason: string): Promise<Store>` — reason required (1–500 chars); audits `store.rejected`.
  - `listPendingRequests(): Promise<Array<Store & { owner: Pick<User, "id" | "name" | "email" | "phone"> }>>` oldest first.
  - `isSlugAvailable(slug: string): Promise<boolean>`.
  - `getStorefrontStore(slug: string): Promise<{ state: "active"; store: Store } | { state: "coming_soon" } | { state: "unavailable" } | { state: "not_found" }>` — pending/rejected → `coming_soon`, suspended → `unavailable` (Review Focus 4).

- [ ] **Step 1: Write the failing tests**

```ts
it("submits a pending request with the owner as member", async () => {
  const s = await submitStoreRequest(ownerId, input({ slug: "Shoes-Ali" }));
  expect(s).toMatchObject({ slug: "shoes-ali", status: "pending" });
  expect(await unscopedDb.storeMember.findFirst({ where: { storeId: s.id, userId: ownerId, role: "owner" } })).not.toBeNull();
});
it("rejects taken, reserved and invalid slugs", async () => {
  await submitStoreRequest(ownerId, input({ slug: "shoes-ali" }));
  await expect(submitStoreRequest(otherId, input({ slug: "SHOES-ALI" }))).rejects.toMatchObject({ code: "slug_taken" });
  await expect(submitStoreRequest(otherId, input({ slug: "admin" }))).rejects.toMatchObject({ code: "slug_invalid" });
});
it("rejects a currency the country does not allow", async () => { /* create EUR not linked to SY → currency_not_allowed */ });
it("approve, reject and resubmit follow the allowed transitions and audit", async () => {
  const s = await submitStoreRequest(ownerId, input());
  await rejectStoreRequest(adminId, s.id, "يرجى إضافة وصف");
  await expect(approveStoreRequest(adminId, s.id)).rejects.toThrow();
  await resubmitStoreRequest(ownerId, s.id, input({ requestNote: "تمت الإضافة" }));
  const a = await approveStoreRequest(adminId, s.id);
  expect(a.status).toBe("active");
  expect((await unscopedDb.auditLog.findMany({ where: { targetId: s.id }, orderBy: { createdAt: "asc" } })).map(l => l.action))
    .toEqual(["store.requested", "store.rejected", "store.resubmitted", "store.approved"]);
});
it("another owner cannot resubmit someone else's request", async () => { /* expect throw */ });
it("storefront lookup maps statuses", async () => {
  const s = await submitStoreRequest(ownerId, input({ slug: "abc-shop" }));
  expect(await getStorefrontStore("abc-shop")).toEqual({ state: "coming_soon" });
  await approveStoreRequest(adminId, s.id);
  expect((await getStorefrontStore("abc-shop")).state).toBe("active");
  await unscopedDb.store.update({ where: { id: s.id }, data: { status: "suspended" } });
  expect(await getStorefrontStore("abc-shop")).toEqual({ state: "unavailable" });
  expect(await getStorefrontStore("nope-shop")).toEqual({ state: "not_found" });
});
```

- [ ] **Step 2:** Run `npm test -- requests` → FAIL.
- [ ] **Step 3:** Implement. Status changes use `updateMany({ where: { id, status: <expected> } })` and treat `count === 0` as an invalid transition, so two admins clicking at once can't double-approve.
- [ ] **Step 4:** Run `npm test -- requests` → PASS.
- [ ] **Step 5: Commit** `feat: add store request submission, review and storefront lookup`

---

### Task 9: Screens — owner signup to approved dashboard, admin requests queue, storefront status pages

**Files:**
- Create:
  - Dashboard: `app/(dashboard)/d/signup/page.tsx`, `d/login/page.tsx`, `d/change-password/page.tsx`, `d/request/page.tsx` (form + status), `d/(app)/layout.tsx` (guarded), `d/(app)/page.tsx` (Home placeholder), `components/dashboard/bottom-nav.tsx`, `components/dashboard/side-nav.tsx`, server actions in `app/(dashboard)/d/actions.ts`
  - Admin: `app/(admin)/a/login/page.tsx`, `a/(app)/layout.tsx` (guarded), `a/(app)/page.tsx` (overview: count of pending requests), `a/(app)/requests/page.tsx`, server actions in `app/(admin)/a/actions.ts`
  - Storefront: `app/(storefront)/s/[slug]/page.tsx` (active: store name + logo placeholder + "Powered by Matjari" footer unless `remove_matjari_branding`), `coming-soon` and `unavailable` states, `not-found.tsx`
  - Messages for all of the above in both languages.
  - `tests/e2e/store-request.spec.ts`
- Modify: `messages/ar.json`, `messages/en.json`

**Interfaces:**
- Consumes everything from Tasks 3–8. Server actions validate with Zod, call `server/` functions, map `AuthError`/`StoreRequestError` codes to translated messages.
- Dashboard nav (phone: bottom tab bar; ≥1024px: side bar): Home, Orders, Products, Offers, More. Only Home works in this plan; the rest show a "coming soon" placeholder.

Screen behavior:
- **Signup** (`my.*/signup`): name, phone or email, password, country (only enabled countries; Syria preselected). On success → logged in → `/request`.
- **Request** (`my.*/request`): if the user has no store, the request form (store name Arabic, name English optional, store link with live availability check and preview `{slug}.{ROOT_DOMAIN}`, country, currency (filtered by country), business type, note). If pending: "Your request is being reviewed" with the submitted details and a WhatsApp link to the platform `supportWhatsapp` setting (hidden when empty). If rejected: the reason and the form prefilled to edit and resend. If active: redirect to `/`.
- **Login** (`my.*/login` and `admin.*/login`): "phone or email" + password; owner login page shows "Forgot password? Contact us on WhatsApp".
- **Change password**: shown whenever `mustChangePassword` is set (Review Focus 5).
- **Admin requests** (`admin.*/requests`): list of pending requests (owner name, phone/email, store name, link, business type, note, submitted time); Approve button; Reject opens a reason field (required). Visible to `support` read-only (buttons hidden); actions require `admin`.

- [ ] **Step 1: Write the failing e2e test** `tests/e2e/store-request.spec.ts` (390×844, against the test database seeded with an admin):

```ts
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
  await owner.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(owner.getByText("طلبك قيد المراجعة")).toBeVisible();
  await owner.goto("http://my.matjari.localhost:3000/");           // guarded page
  await expect(owner).toHaveURL(/\/request$/);

  const cust = await browser.newPage();
  await cust.goto("http://shoes-ali.matjari.localhost:3000/");
  await expect(cust.getByText("قريباً")).toBeVisible();

  const admin = await browser.newPage();
  await admin.goto("http://admin.matjari.localhost:3000/login");
  await admin.getByLabel("رقم الهاتف أو البريد الإلكتروني").fill(process.env.SEED_ADMIN_EMAIL!);
  await admin.getByLabel("كلمة المرور").fill(process.env.SEED_ADMIN_PASSWORD!);
  await admin.getByRole("button", { name: "تسجيل الدخول" }).click();
  await admin.goto("http://admin.matjari.localhost:3000/requests");
  await admin.getByRole("row", { name: /أحذية علي/ }).getByRole("button", { name: "قبول" }).click();
  await expect(admin.getByText("لا توجد طلبات معلقة")).toBeVisible();

  await owner.goto("http://my.matjari.localhost:3000/");
  await expect(owner.getByRole("navigation", { name: "القائمة الرئيسية" })).toBeVisible();
  await cust.reload();
  await expect(cust.getByText("أحذية علي")).toBeVisible();
  await expect(cust.getByText("Matjari")).toBeVisible();          // branding footer on default plan
});
test("rejected request shows the reason and can be resent", async ({ page }) => { /* reject via server fn in a fixture, then check reason text and prefilled form, resend → "طلبك قيد المراجعة" */ });
test("an owner session does not open the admin site", async ({ page }) => { /* log in on my.*, go to admin.*/requests → admin login page */ });
test("forced password change after support reset", async ({ page }) => { /* reset via fixture, login with temp password → /change-password; visiting / redirects back until changed */ });
test("suspended store shows unavailable page", async ({ page }) => { /* fixture suspends → "المتجر غير متاح مؤقتاً" */ });
test("the whole flow works in English", async ({ page }) => { /* switch locale on signup, check dir=ltr and English labels on request page */ });
```

- [ ] **Step 2:** Run `npm run test:e2e -- store-request` → FAIL.
- [ ] **Step 3:** Build the screens and actions. Use shadcn `Form`, `Input`, `Select`, `Button`, `Card`, `Table` (cards on phones, table ≥768px for the requests list), `Dialog` for the reject reason. Tap targets ≥44px.
- [ ] **Step 4:** Run `npm run test:e2e -- store-request` → PASS.
- [ ] **Step 5:** Run the full suite: `npm run lint && npm run typecheck && npm test && npm run test:e2e` → all pass.
- [ ] **Step 6: Commit** `feat: add owner signup, store request, admin approval and storefront status pages`

---

## Done when

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` all pass.
- Manually, on a phone-sized window: sign up as an owner, send a request, approve it as the seeded admin, open the dashboard and the storefront, in Arabic and English, light and dark.
