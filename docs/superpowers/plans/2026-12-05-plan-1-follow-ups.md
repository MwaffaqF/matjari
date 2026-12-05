# Plan 1 follow-ups

Carried forward from the Plan 1 reviews. Plan 2 must start with the REQUIRED isolation item.

## Required before Plan 2 product/order/offer services
- Cross-store links — DECIDED (owner, 2026-12-05): option A, composite (storeId, id) foreign keys enforced by the database, plus the scoped client refusing relation traversal from store data into platform models, plus store-checked pagination cursors. See design doc section 4.3. Same migration: partial unique index on AttributeDefinition (productTypeId, storeId, key), rename Offer.value for minor units, OfferTarget.category onDelete Cascade.

## Required before Plan 3 storefront routes
- Internal-prefix 404 must also cover paths ending in static file extensions (e.g. /s/x/p/1.png) and //-prefixed paths.

## Required before custom domains / multi-instance hosting
- Restrict the x-forwarded-host fallback to loopback hosts.
- Move the in-memory rate limiter to Redis or the database.

## Deferred minor findings (from per-task and final reviews)
- Task 2: minor (deferred): no DB CHECK for email-or-phone on User (app layer must enforce in signup).
- Task 2: minor (deferred): no unique (productTypeId, storeId, key) on AttributeDefinition (Plan 2/4 must enforce).
- Task 2: minor (deferred): Offer.value holds minor units for fixed_amount without *Minor naming.
- Task 2: minor (deferred): _CategoryToProduct and cross-store FKs (OrderItem/Order, StoreCity/DeliveryMethod, OfferTarget) not storeId-checked by DB — app code must verify same store (Plan 2/3).
- Task 2: minor (deferred): OfferTarget.category SetNull can leave empty target; prefer Cascade.
- Task 2: minor (deferred): seed admin upsert never updates password.
- Task 2: minor (deferred): DeliveryMethod with orders cannot be deleted (Restrict) — dashboard must deactivate instead.
- Task 3: minor (deferred, HIGH priority for final review): parseMoneyInput strips all commas as grouping — "1,5" (comma decimal) silently becomes 100x; accept comma only as 3-digit grouping or reject.
- Task 3: minor (deferred): money input doesn't strip bidi marks (LRM/RLM/ALM); ".5"/"5." untested.
- Task 3: minor (deferred): localized treats whitespace-only English as present.
- Task 3: minor (deferred): normalizePhone casts countryIso unvalidated; no unknown-country test.
- Task 4: minor (deferred): cursor oracle (findMany cursor with foreign id not checked).
- Task 4: minor (deferred): STORE_SCOPED_MODELS schema regex fragile; use /^\s+storeId\s+String(?!\?)\b/m.
- Task 4: minor (deferred): isCompoundKey relies on underscore naming; comment it.
- Task 4: minor (deferred): pre-existing Vite "configLoader native / ESM in CommonJS" warning in test output (vitest.config.ts, tests/setup/test-db-url.ts) — clean up.
- Task 4: minor (deferred): comment next to Prisma pin that upgrades must re-run scoped tests (uses __internalParams).
- Task 4: minor (deferred): checkFilter underscore compound-key heuristic; $queryRawTyped/$runCommandRaw untested; scopedDb exposes $extends/$connect/$disconnect.
- Task 5: minor (deferred): routing reserved subdomains only admin/my/www (share RESERVED_SLUGS later); trailing-dot/port-mismatch hosts; next-intl latn format dead config (use ar-u-nu-latn when digits render via next-intl); tailwindcss vs @tailwindcss/postcss pin mismatch; duplicate app name on marketing; unused common.language; locale cookie no secure flag; setLocale inline in component file.
- Task 5: minor (deferred): /a/x.png-style paths with static extensions skip proxy 404 guard; //a/x double slash; no test of matcher/proxy 404 (Task 9 e2e could add one).
- Task 6: minor (deferred): session extend update can P2025 under concurrent logout (use updateMany); dummy hash lazily computed; no max password length; rate limiter unbounded map + fixed window; changePassword unrate-limited; P2002 race branch untested; blank name accepted by registerOwner; login limit counts successes; deactivation should invalidate sessions (Plan 4).
- Task 7: minor (deferred): reset actor check outside tx; unknown reset target throws plain Error; non-active first membership redirects to /request even if another store active; thin guard wrappers untested (Task 9 e2e must cover signed-out admin → /login and mustChange); store+plan loaded twice.
- Task 8: minor (deferred): P2002 race test nondeterministic, resubmit P2002 untested; already_has_pending check-then-create race; approve/reject audit outside tx; duplicated admin guard (guards.ts/reset.ts/requests.ts); audit order test uses createdAt only (flaky risk); schema strings unbounded; getStorefrontStore no runtime type guard.
- Task 9: minor (deferred, fix before merge): e2e "لا توجد طلبات معلقة" depends on test order — assert the row is gone instead.
- Task 9: minor (deferred): no support read-only e2e; next-themes script-tag dev warning; getOwnedStore newest vs resolveStoreAccess oldest membership; duplicate queries (layout+page guards, storefront metadata, pending count); form-error role=alert vs aria-live polite; inputMode=email on phone-or-email fields; unused message keys.
- Task 9: minor (deferred): forwarded-host fallback must be restricted to loopback hosts before custom domains ship; TRUSTED_PROXY_HOPS must be set per deployment.
- Final: minor (deferred): "0,500" parses as 500 (require [1-9] first group when comma present); whitespace TRUSTED_PROXY_HOPS coerces to 0; seed credential check blocks re-seed in prod with placeholder; mixed-case existing admin email → second admin on re-seed; login/logout audit without IP; cookie Set-Cookie on every GET incl. prefetch.
- Final: deferred to later plans (confirmed by final reviewer): login lockout counts successes and keys identifier only; login phone parsing always SY; locale cookie host-only across sites; platform-role check duplicated 3x (assertPlatformRole helper); second store via crafted call; __Host- cookie prefix; internal-prefix 404 must cover static-extension paths before Plan 3; Plan 2 REQUIRED isolation task (+ AttributeDefinition partial unique, Offer.value rename, cursor scoping).
