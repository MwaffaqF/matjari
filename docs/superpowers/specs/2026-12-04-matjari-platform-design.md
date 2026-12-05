# Matjari (متجري) — Platform Design

Date: 2026-12-04
Status: Awaiting owner approval

## 1. Intent

Matjari lets small local shops launch their own online store in minutes and run it from a phone.
It starts in Arabic-speaking markets and is bilingual (Arabic and English) from day one.

The platform has three sides:

- **Platform admin (Matjari team):** manages every store and account, monitors and supports stores, audits activity, and switches features and pages on per store as add-ons.
- **Store owner (and staff):** sets up the store's visual identity and profile, manages categories, products and offers, and handles incoming orders.
- **Customer:** browses a store, adds items to a cart, and confirms an order with name, phone, delivery method and city. No account, no online payment.

### Why it is different

- Built for **small local shops**, not for brands with large catalogs or IT staff.
- **Arabic-first**, with real right-to-left (RTL) layouts, plus English.
- **Mobile-first on both sides:** customers mostly shop on phones, and many owners only have a phone. The dashboard must be fully usable on a phone.
- **Minimal steps for customers:** add, view and confirm each take one obvious tap.
- **Modern look, light and dark themes.**

## 2. Goals, non-goals, anti-goals

### Goals (first version)

1. A store owner can send a store request in a few minutes on a phone. Once the platform admin approves it, the owner can brand the store, add categories and products, and share a working store link in under 15 minutes.
2. A customer can go from opening the store link to a confirmed order in three screens or fewer: browse, cart sheet, one-form checkout.
3. Owners see and manage new orders from the dashboard on a phone.
4. The platform admin can see all stores, suspend or reactivate them, switch add-ons on and off, and read an audit log.
5. Every screen works in Arabic (RTL) and English (LTR), in light and dark themes.

### Non-goals (not in the first version)

- Online payment (cards, wallets). Orders are cash on delivery or paid on pickup.
- Native mobile apps.
- Customer accounts, wishlists, reviews.
- Multi-warehouse inventory, accounting, invoicing, shipping-company API integrations.
- Marketplace (one site listing products from many stores).

### Anti-goals (would be a failure even if it technically works)

- Checkout that needs more than one form, an account, or an OTP before the order is placed.
- A dashboard that is only comfortable on a laptop.
- Arabic that looks like a mirrored afterthought: broken alignment, LTR icons, mixed-direction numbers.
- One store ever able to see or change another store's data.
- A slow storefront on a mid-range phone on a 3G/4G connection.

## 3. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | One Next.js app for all three sections (admin, store dashboard, storefront), with server code, PostgreSQL and Prisma in the same project. | Fastest to build, one deploy, one place to change things. A separate API would be added later only if a mobile app is ever needed. |
| B | Standalone backend API (e.g. NestJS) plus three separate front-end apps in one repo. | Clean for mobile apps and separate teams, but four apps to build and deploy, and roughly 1.5 to 2 times longer to the first version. |
| C | Supabase (hosted backend service) plus Next.js. | Quick start, but admin controls, add-ons and auditing end up as database security rules that are hard to manage, and the platform is tied to that vendor. |

**Picked: A.** The owner chose it because it fits "launch quickly, keep it simple", there is no mobile app in the plan, and the server code is kept in its own folder so it can be put behind an API later without a rewrite.

## 4. Architecture

### 4.1 One app, three sections, chosen by host name

| Section | Users | Address | Access |
|---|---|---|---|
| Platform admin | Matjari team | `admin.matjari.app` | platform admins only |
| Store dashboard | store owners and staff | `my.matjari.app` | logged-in members of that store only |
| Storefront | customers | `{store-slug}.matjari.app` | public |

A Next.js middleware reads the request host and rewrites to the right section:

- `admin.*` goes to `app/(admin)`
- `my.*` goes to `app/(dashboard)`
- any other subdomain goes to `app/(storefront)/[store]`, with the subdomain as the store slug
- later: custom domains (an add-on) are looked up in a `Domain` table and routed to that store's storefront

For local development, sections can also be reached by path (`/_admin`, `/_dashboard`, `/_s/{slug}`) so subdomains are not required on a laptop. The domain name `matjari.app` is a placeholder; the real domain is the owner's decision.

### 4.2 Project layout

```
matjari/
├── app/
│   ├── (admin)/        platform admin
│   ├── (dashboard)/    store dashboard
│   ├── (storefront)/   public store pages
│   └── api/            only for things that must be HTTP endpoints (image upload, webhooks later)
├── components/         shared UI
├── server/             all backend logic: data access, permissions, tenant scoping, audit log
├── prisma/             schema and migrations
├── messages/           ar.json, en.json
└── middleware.ts       host-based routing, locale detection
```

Rule: pages and server actions never call Prisma directly. They call functions in `server/`, which enforce permissions and store scoping.

### 4.3 Multi-store data isolation

- Shared database, shared tables. Every store-owned row has a `storeId`.
- All store-scoped reads and writes go through a data-access layer in `server/` that takes the current store context (resolved from the logged-in member in the dashboard, or from the host slug in the storefront) and always filters by `storeId`.
- Implement this as a Prisma client extension that injects `storeId` into queries on store-scoped models and throws if the context is missing. Platform-admin code uses an explicit, separately named unscoped client.
- Automated tests must prove that store A cannot read or modify store B's products, orders, offers or settings.
- **Cross-store links are refused by the database (decided by the owner, option A).** Every link between store-owned rows includes the store: child tables reference their parent through a composite foreign key `(storeId, parentId)` → parent `(storeId, id)`, with a matching `@@unique([storeId, id])` on each parent. A row can therefore never point at another store's row, even if application code has a bug. This applies to product images, variants and categories, offer targets, delivery methods and city fees, order items and status changes, and store members.
- **Reads cannot hop across stores.** The store-scoped client refuses `include`/`select`/relation filters that lead from store data into platform models that fan out to other stores (e.g. product → product type → all products). Features that need such data get it through dedicated functions that filter by store. Pagination cursors are checked to belong to the current store.
- Chosen over separate databases or a schema per store: one database keeps hosting, structure updates and platform-wide admin numbers simple for many small stores, and any single store can still be exported by `storeId` to its own database later if ever needed.
- This is the first task of Plan 2, before any product, offer or order features are built.

### 4.4 Tech stack

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router), TypeScript, React Server Components, Server Actions |
| Database | PostgreSQL |
| ORM | Prisma |
| Auth | Small built-in session auth (Argon2 password hashes, database sessions, host-only cookies). Owners log in with email or phone + password; admin accounts are created by admins. Chosen over Auth.js/Better Auth because phone + password without SMS codes does not fit those libraries cleanly. |
| Styling | Tailwind CSS, using logical properties (`ms-`, `me-`, `ps-`, `pe-`) so RTL works without separate styles |
| UI kit | shadcn/ui (Radix) components, adapted for RTL |
| i18n | next-intl, locales `ar` (default) and `en` |
| Theme | `next-themes`; light, dark, follow-system |
| Image storage | S3-compatible object storage (Cloudflare R2 suggested), images resized to WebP on upload with `sharp` |
| Validation | Zod, shared between forms and server |
| Tests | Vitest for server logic, Playwright for end-to-end flows on a phone-sized viewport |
| Hosting | Vercel to start, or a single VPS with Docker; managed PostgreSQL (e.g. Neon, Supabase Postgres, or a provider's managed DB) |

Hosting provider and domain are the owner's decisions and can be settled at deploy time; nothing in the design depends on them.

## 5. Roles and permissions

| Role | Scope | Can |
|---|---|---|
| Platform admin | all stores | everything, including suspending stores, managing add-ons and plans, viewing audit logs, impersonating a store owner for support (logged) |
| Platform support | all stores | read-only view of stores and orders, read-only impersonation (sees the dashboard as the owner but cannot change anything; logged), no billing or add-on changes |
| Store owner | own store | everything in the dashboard, including store settings and staff |
| Store staff | own store | manage products, categories, offers and orders; no store settings, staff or deletion |
| Customer | none | browse and place orders; no login |

A user account can belong to more than one store (for owners who run two shops); the dashboard has a store switcher.

## 6. Data model (main entities)

Store-scoped entities carry `storeId`. All entities have `createdAt` and `updatedAt`.

- **User**: name, email (optional), phone (optional; at least one required), password hash, platformRole (`none` / `support` / `admin`), preferred locale and theme.
- **Store**: slug (unique, lowercase Latin letters, digits and hyphens), status (`pending` / `active` / `rejected` / `suspended`), request info (business type, short note from the owner, rejection reason if rejected), name (ar, en), description (ar, en), logo, cover image, brand colors (primary, accent), default locale, currency (one of the currencies the admin has enabled), country, contact phone, WhatsApp number, email, address (optional), map link (optional), social links (Instagram, Facebook, TikTok, Snapchat, X, website), services offered (a list of short bilingual text items, e.g. "gift wrapping", "home delivery").
- **StoreMember**: user, store, role (`owner` / `staff`).
- **ProductType** (platform-level templates, managed by the admin): name (ar, en), and an ordered list of **AttributeDefinitions**: key, label (ar, en), kind (`text`, `number`, `select`, `multi-select`, `color`), options (for select kinds, each bilingual), `isVariant` (whether it creates purchasable variants, e.g. shoe size and color) and `required`.
  Seed types: General, Clothing, Shoes, Electronics, Food & Groceries, Cosmetics, Accessories.
- **Store custom attributes**: a store can add its own AttributeDefinitions to a product type for its own use only (stored with `storeId`).
- **Category**: store, name (ar, en), image (optional), parent category (optional, one level of nesting), sort order, visible flag.
- **Product**: store, product type, categories (many), name (ar, en), description (ar, en), base price, compare-at price (optional, shown struck through), SKU (optional), images (ordered list, first is the cover; storefront shows them as a swipeable slider), attribute values (non-variant specs such as material or brand), status (`draft` / `active` / `hidden`), track-stock flag, stock quantity (when not using variants), featured flag, sort order.
- **ProductVariant**: product, combination of variant attribute values (e.g. size 42 + color black), price override (optional), stock (optional), SKU (optional), active flag.
- **Offer**: store, name (ar, en), type (`percentage` / `fixed_amount`), value, target (`all_products` / `categories` / `products`), target IDs, starts at, ends at (optional), occasion label (optional, bilingual, e.g. "Eid offers"), banner image (optional), show banner on storefront flag, active flag.
- **DeliveryMethod**: store, type (`pickup` / `store_delivery` / `courier`), name (ar, en), active flag, and per-city fees.
- **Currency** (platform-level, managed by the admin): ISO code (e.g. SYP, USD), name (ar, en), symbol (ar, en), decimal places, symbol position, enabled flag. Countries list which currencies their stores may choose.
- **Country** and **City** (platform-level, bilingual, managed by the admin; for Syria the "cities" are the 14 governorates) and **StoreCity**: which cities a store delivers to, and the delivery fee per city per delivery method.
- **Order**: store, order number (sequential per store, e.g. #1001), customer name, customer phone, delivery method, city, address details (free text, optional), customer note (optional), status, item subtotal, discount total, delivery fee, total, currency, locale used, created from IP hash (for abuse limits).
- **OrderItem**: order, product, variant, snapshot of name, attributes and image, unit price, applied offer, discounted unit price, quantity, line total. Snapshots keep orders accurate after products change.
- **OrderStatusChange**: order, from, to, by user, note, time.
- **Plan** and **AddOn** (platform-level): see section 10.
- **StoreFeature**: store, feature key, enabled, enabled by, enabled at, expires at (optional).
- **AuditLog**: actor user (or system), store (optional), action, target type and ID, before and after summary (JSON), IP hash, time.

## 7. Storefront (customer side)

### 7.1 Principles

- Phone first. Layouts are designed at 360–430 px wide, then widened.
- One thumb, few taps. Primary actions sit within thumb reach at the bottom of the screen.
- No login, no pop-ups, no forced sign-ups.
- Fast: server-rendered pages, optimized images, no heavy client libraries. Target: Largest Contentful Paint under 2.5 s on a mid-range phone over 4G.

### 7.2 Pages and flow

```
[Store home] ──tap product──► [Product page] ──Add──► (cart sheet slides up)
     │                                                     │
     └──"+" on a product card adds directly ───────────────┤
                                                           ▼
                                           [Checkout: one form] ──Confirm──► [Order confirmed]
```

- **Store home:** cover image and logo, store name and short description, active offer banners, category chips that scroll sideways, product grid (two columns on phones). Each product card shows image, name, price (with discounted and struck-through original price when an offer applies) and a "+" button.
  - Tapping "+" on a product with no variants adds one to the cart immediately and shows a small confirmation.
  - On a product with variants, "+" opens a compact bottom sheet to pick the options (e.g. size, color), then adds.
- **Category page:** same grid, filtered; a simple sort (newest, price).
- **Search:** a search field on the home page, searching product names in both languages.
- **Product page:** image slider (swipe, dots, tap to zoom), name, price and offer badge, variant pickers as large tappable chips, specifications list, description, a sticky "Add to cart" bar at the bottom with a quantity stepper.
- **Cart:** a bottom sheet (side drawer on desktop) reachable from a floating cart button showing the item count. Change quantity, remove, see subtotal, discounts, and a "Checkout" button. The cart is saved in the browser (localStorage) per store.
- **Checkout (one screen):** full name, phone number (with country code from the store's country, validated), delivery method (large option cards; delivery options only show the cities the store serves), city (searchable select), address details (shown only for delivery methods that need it), optional note, an order summary with delivery fee and total, and one "Confirm order" button.
- **Order confirmed:** order number, summary, what happens next, in one clear line: "Message the store to continue your order, or the store will contact you on {phone}", with a "Message the store on WhatsApp" button prefilled with the order number and summary (shown if the store has a WhatsApp number; otherwise only the "the store will contact you" line).
- **Store info page:** about, services, address and map link, social links, contact buttons.

### 7.3 Abuse protection

- Rate limit order creation per IP hash and per phone number.
- A hidden honeypot field on checkout.
- Re-check prices, offers, stock and delivery fees on the server when placing the order; never trust the cart's numbers.

## 8. Store dashboard (store owner side)

### 8.1 Principles

- Fully usable on a phone. On phones, navigation is a bottom tab bar (Home, Orders, Products, Offers, More). On desktop it becomes a side bar.
- The most common tasks take one or two taps from Home.
- Forms are short, with sensible defaults; everything optional is collapsed under "More options".

### 8.2 Onboarding (target: under 15 minutes on a phone)

1. Sign up with phone or email and a password. Password reset: by email link when the account has an email; phone-only accounts are reset by platform support: the owner contacts support (the login page shows a "Forgot password? Contact us on WhatsApp" link), support sets a temporary password from the admin panel (logged in the audit log) and shares it with the owner, and the owner must change it at the next login. No SMS provider is used.
2. Store name (Arabic, and optionally English), store link (slug suggested from the name, checked for availability), country, currency, business type and an optional note to the Matjari team. Submitting this sends the **store request**.
   *Waiting for approval:* the owner can log in but sees only a "Your request is being reviewed" screen with the request details and a WhatsApp contact link; there is no access to the store dashboard and the store link shows a neutral "coming soon" page. When the admin approves, the owner gets full dashboard access (and an email, if the account has one; the status screen updates on next visit). If rejected, the owner sees the reason and can edit and resend the request.
   *After approval, the setup continues:*
3. Logo, cover photo and brand color (pick from presets or enter custom; logo colors can be suggested from the uploaded logo).
4. Optional: paste Instagram/Facebook links (see section 11).
5. Choose delivery methods and cities with fees (defaults: pickup on, delivery off).
6. Add the first category and product (the product form opens with the product type chosen).
7. Done: share the store link, with copy, WhatsApp share and a QR code.

A checklist on Home shows any steps not yet completed.

Every new store needs admin approval before the owner can access it (decided by the owner of Matjari).

### 8.3 Sections

- **Home:** today's new orders, orders awaiting action, quick stats (orders and sales this week), setup checklist, quick actions (add product, create offer, share store).
- **Orders:** a list filtered by status, newest first, with a badge for new orders. Order detail shows customer, items, totals, delivery info, status history, and buttons: call customer, WhatsApp customer (prefilled message), change status.
  Statuses: `new` → `confirmed` → `preparing` → `out_for_delivery` / `ready_for_pickup` → `completed`; or `cancelled` from any state before completion (with reason). If stock is tracked: checkout is blocked for items that are out of stock at the moment of ordering (no overselling); a `new` order does not hold stock, stock is deducted when the owner moves the order to `confirmed`, and returned if a confirmed order is cancelled. This keeps fake orders from locking a small shop's stock. If stock runs out between ordering and confirming, the dashboard warns the owner on the confirm button.
- **Products:** list with search and filter (category, status, out of stock); quick toggles for visible/hidden and in/out of stock right in the list; a quick-edit for price. Product form: type, names, description, images (multiple upload from phone camera or gallery, drag to reorder, first is cover), price and compare-at price, categories, specifications (fields come from the product type), variants (pick the variant attributes and values; the variant table is generated, with optional price and stock per row), stock tracking.
- **Categories:** create, rename, reorder, nest one level, show or hide.
- **Offers:** create an offer by picking type and value, then targets (whole store, categories, or chosen products), dates, optional occasion label and banner. A preview shows how prices will look. List shows active, scheduled and ended offers. An item can be in only one offer at a time; overlaps are resolved by the "Move these items to the new offer?" step (section 16, item 1).
- **Store settings:** identity (name, description, logo, cover, colors), contact and social links, address and map link, services offered, delivery methods and city fees, default store language, staff management (owner only), store link and QR code.
- **Add-ons:** shows which add-ons are on for this store and which are available (with "request" or "contact us"; billing is out of scope for the first version).

## 9. Platform admin

- **Overview:** number of stores by status, new stores this week, orders across the platform today and this week, stores needing attention (pending approval, inactive for 30+ days). A customer "report this store" feature is not in the first version.
- **Store requests:** a queue of pending requests with the owner's details, store name, link, business type and note; approve, or reject with a reason.
- **Stores:** list with search and filters; store detail with profile, members, plan, enabled add-ons, order and product counts, recent activity; actions: approve, suspend (with reason; the storefront shows a neutral "temporarily unavailable" page), reactivate, change plan, enable or disable add-ons (with optional expiry), impersonate the owner for support (shown with a banner, every action logged).
- **Accounts:** list of users, their stores, last login; reset password, deactivate.
- **Product types:** create and edit the platform product-type templates and their attributes.
- **Locations:** manage countries and cities (bilingual).
- **Currencies:** add, edit, enable and disable currencies (code, names, symbol, decimal places), and set which currencies each country allows.
- **Plans and add-ons:** define plans and which features each plan includes; define add-ons.
- **Audit log:** filterable by store, user, action and date.
- **Platform settings:** supported countries, default plan, WhatsApp support number shown to owners.

## 10. Plans, add-ons and feature switches

- Every optional feature has a **feature key**. A store's effective features = features included in its plan + add-ons enabled for that store (`StoreFeature`), minus anything expired.
- Server code checks features with one function (e.g. `hasFeature(store, "custom_domain")`) and the UI hides what is off. Pages behind a disabled feature return "not found" on the storefront and an "upgrade" notice in the dashboard.
- First version ships the switch mechanism and these keys (implementation of the feature itself is in brackets when it is later):
  - `offers` (first version)
  - `store_info_page` (first version)
  - `extra_staff_accounts` (first version; see the staff limit below)
  - `custom_domain` (later)
  - `whatsapp_order_notifications` (later)
  - `advanced_analytics` (later)
  - `remove_matjari_branding` (first version; hides "Powered by Matjari" in the storefront footer)
- Plans also carry limits. First version has one limit: **staff accounts per store**.
- **Default plan (seeded):** offers, store info page; one account per store (the store manager, who is the owner); "Powered by Matjari" shown in the storefront footer. Extra staff accounts and removing the branding are paid add-ons or higher plans.
- Payment for plans and add-ons is handled outside the system in the first version; the admin switches them on manually.

## 11. Importing store details from social links

- Owners can paste Instagram and Facebook links to save them as social links. That always works.
- Automatically pulling the profile picture, bio and so on from those platforms is limited: Meta only shares that data through its APIs with an account that logs in and grants permission, and scraping pages is unreliable and against their terms.
- First version: save links, and prefill what can be read reliably from the public link preview (Open Graph title, description and image) where it is available, letting the owner accept or edit each field. Manual entry is always available.
- Later: "Connect Instagram/Facebook" via Meta's official login for business accounts, to import the profile picture, bio and optionally recent posts as product drafts.

## 12. Languages, direction and themes

- Two interface languages: Arabic (default, RTL) and English (LTR). The `<html>` element gets `lang` and `dir`. A language switch is on every section.
- All layout uses logical CSS properties; directional icons (arrows, chevrons, back buttons) flip in RTL; the image slider swipe direction follows the reading direction.
- Numbers: Western digits (0–9) by default in both languages for prices and phone numbers (common in Gulf and Levant commerce and avoids input problems); this can be made a per-store setting later.
- Store content (names, descriptions, offer labels) is entered in Arabic and optionally English. When a visitor views the store in English and an English value is missing, show the Arabic value.
- Storefront default language is the store's default locale; the visitor's choice is remembered in a cookie.
- Fonts: one Arabic-friendly font family that also covers Latin (e.g. IBM Plex Sans Arabic, or Tajawal or Cairo), loaded through `next/font`.
- Themes: light, dark, and follow-system, on all three sections. The storefront applies the store's brand colors in both themes; brand colors are automatically adjusted for contrast in dark mode so text stays readable (WCAG AA).

### 12.1 Matjari brand (decided by the owner, 2026-12-05)

Direction "Souq, Pomegranate & Gold": warm and friendly, soft rounded shapes, generous spacing. Applies to Matjari's own screens (marketing, signup, owner dashboard, platform admin, "Powered by Matjari"). Each storefront uses the store's own colours, logo and cover on a neutral base that shares Matjari's layout, type and shapes.

| Token | Light | Dark |
|---|---|---|
| Primary (pomegranate) | #8E1F35 (hover #6E1729), white text | #8E1F35 cards; gold #E9B44C for active nav and links |
| Accent (gold, offers and main actions) | #E9B44C with dark text #2A1A1D | same |
| Background | #FBF8F5 | #170C0F |
| Surface (cards) | #FFFFFF | #26151A |
| Border | #E9DED8 | #3D242B |
| Text / muted text | #2A1A1D / #6A5A5D | #F5ECEE / #BBA7AC |
| Status badge | #FBEFD6 / #7A5200 | #3A2E16 / #F0CB7E |

Type: Readex Pro (headings) + IBM Plex Sans Arabic (body), both covering Arabic and Latin. Radii: cards 16–18 px, buttons and inputs 12 px, chips fully rounded. Brand name is written "Matjari" in both languages. The logo is a placeholder (shop-front mark) until a real one is made. Mockups: the "Matjari — visual directions" design canvas.

## 13. Notifications

- First version: new orders appear in the dashboard with a badge and an in-browser sound/notification while the dashboard is open; owners can enable web push notifications on their phone (supported by modern mobile browsers when the dashboard is added to the home screen as a PWA).
- The dashboard is installable as a PWA (home-screen icon, full-screen), which gives owners an app-like experience without a native app.
- Contacting the customer is done by the owner using call or WhatsApp links with prefilled messages. Automatic WhatsApp or SMS messages are a later add-on.

## 14. Security and privacy

- Passwords hashed (Argon2 or bcrypt); secure, HTTP-only session cookies scoped so a dashboard session is not sent to storefront subdomains.
- Store isolation enforced in the data layer (section 4.3) and covered by tests.
- Role checks on every server action.
- Customer phone numbers and names are visible only to that store's members and platform admins; they are not exposed on the storefront.
- Uploads: images only, size limit (e.g. 8 MB before resizing), content-type checked, re-encoded on the server.
- Audit log for admin actions, impersonation, store settings changes, product deletions and order status changes.
- Rate limits on login, sign-up and order creation.

## 15. Phases

**Phase 1: MVP**

- Project setup: Next.js, Prisma, PostgreSQL, session auth, Tailwind, next-intl, themes, host-based routing, store-scoped data layer with isolation tests.
- Store onboarding and settings (identity, contact, social links, services, delivery and cities).
- Product types (seeded), categories, products with images and variants.
- Offers (percentage and fixed, on all, categories or products, scheduled, occasion banner).
- Storefront: home, category, search, product, cart sheet, one-form checkout, confirmation, store info page.
- Orders in the dashboard with statuses, call and WhatsApp links.
- Platform admin: stores (approve, suspend, add-ons), accounts, product types, cities, audit log, platform settings.
- Feature switch mechanism with the first-version keys.
- PWA for the dashboard, web push for new orders.
- Arabic and English, light and dark, across everything.

**Phase 2 (candidates, to be prioritized later)**

- Custom domains, connect Instagram/Facebook import, WhatsApp order notifications, advanced analytics, coupon codes, online payments, plan billing, customer order tracking page by order number and phone.

## 16. Decisions made by Claude (for the owner to check)

These were not discussed and were chosen as sensible defaults:

1. One offer per item at any time (decided by the owner of Matjari). When a store creates or edits an offer that would cover items already in another active or scheduled offer for overlapping dates, the dashboard lists those items and asks: "Move these items to the new offer?" Confirming moves them (they are excluded from the old offer); cancelling saves the new offer without them. The server enforces that no item is in two overlapping offers.
2. Orders are cash on delivery or pay on pickup; no online payments in the first version.
3. While a request is pending, the owner sees only a status screen (no dashboard), and the store link shows "coming soon". Rejected requests can be edited and resent.
4. Each store has one currency, chosen at signup from the currencies the admin has enabled for its country.
5. Western digits in both languages by default.
6. One level of category nesting.
7. Product types are platform templates; stores can add their own extra attributes (recommended by Claude, accepted by the owner): templates make adding a product quick and consistent, and custom attributes cover anything a template lacks.
8. Store addresses are `{slug}.matjari.app`; `matjari.app` is a placeholder until the real domain is chosen.
9. Customers get no automatic message; the confirmation page says "Message the store to continue your order, or the store will contact you", with a WhatsApp button.
10. Stock is deducted when the owner confirms an order, not when it is placed; out-of-stock items cannot be ordered.
11. Support staff impersonation is read-only; only platform admins can impersonate with full access.
12. Phone-only owner accounts reset passwords through platform support, who set a temporary password and share it; no SMS provider.
13. No "report this store" feature in the first version.
14. Money is stored as integers in the currency's smallest unit, with the number of decimal places taken from the admin's currency settings.
15. "One store manager account" on the default plan is read as: the owner's account is the only account; adding any staff member needs the add-on. It is stored as a number on the plan, so changing it to "owner + 1 manager" is a setting, not a code change.
16. Seed currencies: Syrian pound (SYP) and US dollar (USD), both editable by the admin. Seed locations: Syria and its 14 governorates as the delivery cities (Appendix A).

## 17. Left to the builder

- Exact visual design (spacing, typography scale, component styling) within the principles above.
- Choice of managed PostgreSQL and object-storage providers, and of hosting, until the owner decides.
- Exact rate-limit numbers, image sizes and caching strategy.
- Seed data contents (product-type attributes) beyond the examples given.
- Data-residency and legal rules are out of scope for now (owner's decision).

## Appendix A. Seed locations: Syria

The 14 governorates are the seeded cities, each with Arabic and English names:

Damascus (دمشق), Rif Dimashq (ريف دمشق), Aleppo (حلب), Homs (حمص), Hama (حماة), Latakia (اللاذقية), Tartus (طرطوس), Idlib (إدلب), Deir ez-Zor (دير الزور), Raqqa (الرقة), Al-Hasakah (الحسكة), Daraa (درعا), As-Suwayda (السويداء), Quneitra (القنيطرة).

The admin can add, rename or disable entries after launch.
