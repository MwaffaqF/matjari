# Plan 2B: Catalog — Categories, Products, Photos, Variants

**Goal:** an approved owner (or staff member) can build the store's catalog from a phone: categories, products with prices, several photos shown as a slider, specifications from the product type, sizes/colours with their own stock, and a setup checklist on the dashboard home. Customers see active products on the storefront.

**Spec:** `docs/superpowers/specs/2026-12-04-matjari-platform-design.md` sections 6 (Category, Product, ProductImage, ProductVariant, AttributeDefinition), 7.2 (product cards, product page), 8.2 (checklist), 8.3 (Products, Categories).
**Execution:** native, slice by slice; each slice ships as its own pull request after unit + browser tests (both routing modes), with a focused security review only where it touches isolation or uploads.

## Global constraints
All Plan 1/2A constraints hold: Arabic-first RTL, logical CSS, all copy in `messages/*.json`, phone-first, store data only via `scopedDb` (scalar foreign keys, no nested relation writes), `storeId` only from `requireStoreAccess()`, money as `*Minor` parsed with `parseMoneyInput` and the store currency's decimals, every write audited, URLs via `server/routing/urls.ts`. Owner **and staff** can manage the catalog (spec section 5); only settings are owner-only.

## Slice 1 — Categories and products (core)
- `server/catalog/categories.ts`: list (tree, one level), create/update (names, visible, parent: top-level only, same store — DB trigger also enforces), reorder (move up/down), delete (only when empty: no children; products are unlinked).
- `server/catalog/products.ts`: list with search (name ar/en), filter (category, status, out of stock), create/update (product type, names, description, price, compare-at price > price, SKU, categories, status draft/active/hidden, featured, track stock + quantity), quick toggles (visible/hidden, in/out of stock), quick price edit, delete.
- Dashboard: **Products** tab (list with search, filters, quick toggles; "Add product"), product form page, **Categories** page (from Products tab).
- Storefront home: grid of active products (name, price, compare-at struck through, first photo placeholder), category chips. (Product page, cart and checkout are Plan 3.)
- Tests: services (validation, money parsing, cross-store ids refused, compare-at rule, delete rules), browser test (create category + product → appears on storefront; hidden product does not).

## Slice 2 — Photos and specifications
- Product photos: up to 8 per product, upload (reuses the image pipeline, kind `product`), reorder, first = cover, delete (removes from storage); storefront card uses the cover; a swipeable slider component (used by Plan 3's product page, shown in the product form preview).
- Specifications: product form renders the product type's non-variant attributes (text/number/select/multi-select/colour) and validates values; store custom attributes per product type (owner adds key/label/kind/options), unique `(productType, store, key)` enforced in code (follow-up from Plan 1).
- Category image (optional).
- Tests: photo limits, ordering, cleanup, attribute validation, custom attribute uniqueness.

## Slice 3 — Variants and setup checklist
- Variants: pick variant attributes (e.g. size + colour) and values → variant table generated (combinations), optional price override and stock per row, active flag; editing keeps existing rows by combination; removed combinations are deactivated (orders will reference them).
- Product "in stock" derives from variants when present.
- Dashboard home setup checklist: logo, colour/description, contact (WhatsApp), delivery method, first category, first product, share link — each linking to its screen; hidden once complete.
- Tests: combination generation, price/stock overrides, deactivation instead of delete, checklist state.
