# Plan 3: Shopping and Orders

**Goal:** customers browse a store on their phone, open a product (photo slider, size/colour picker), add to a cart, and confirm an order on one short form (name, phone, delivery method, city, address, note). Owners and staff receive and manage orders from the dashboard, with call/WhatsApp buttons and stock handled on confirmation.

**Spec:** sections 7 (storefront, checkout, abuse protection), 8.3 (orders and statuses), 13 (notifications), 16 items 3–4 (stock deducted on confirmation; no automatic customer messages).
**Execution:** native, slice by slice, one PR each; unit + browser tests (both routing modes); focused review for the public order endpoint.
**Order:** Plan 3 before Plan 2C (offers), at the owner's request; prices are list prices until offers exist.

## Slice 1 — Product page, cart and checkout
- Product page `/p/{id}`: swipeable photo slider, price, options as chips (only available combinations; variant price override), specifications, description, sticky "Add to cart" with quantity.
- Cart: saved in the browser per store; floating cart button with count; bottom sheet to change quantities/remove; priced on the server (current prices, availability).
- Checkout page: one form; delivery methods from the store's settings; cities limited to those the method serves; fee shown; total.
- Placing an order (public, server-side): re-reads prices and stock, refuses unavailable items, validates phone for the store's country, sequential order number per store, snapshots items, rate limits per IP and per phone, honeypot field. Confirmation page with order number and "Message the store on WhatsApp".
- Security fix (follow-up from Plan 1): internal-prefix 404 also for paths ending in a file extension.

## Slice 2 — Orders in the dashboard
- Orders tab: list by status (new first, badge count), detail with items, totals, delivery info, status history.
- Status flow: new → confirmed → preparing → out for delivery / ready for pickup → completed; cancel (with reason) before completion. Stock is deducted on confirm (variants or product), returned if a confirmed order is cancelled; confirm warns when stock ran out meanwhile.
- Call and WhatsApp customer buttons with a prefilled message.

## Slice 3 — New-order alerts
- Badge and sound while the dashboard is open (polling), installable dashboard (PWA manifest, icons), optional web push for new orders.
