import { beforeEach, describe, expect, it } from "vitest";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { getStorefrontProduct } from "@/server/shop/catalog";
import { priceCart } from "@/server/shop/cart";
import { getCheckoutOptions, getOrderConfirmation, ORDER_RATE_LIMITS, placeOrder, OrderError } from "@/server/shop/orders";
import { saveDeliveryMethod } from "@/server/stores/delivery";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

const PHONE = "0933123456";

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const general = await unscopedDb.productType.findFirstOrThrow({ where: { key: "general" } });
  const shoes = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
  const [damascus, aleppo] = await unscopedDb.city.findMany({ orderBy: { sortOrder: "asc" }, take: 2 });
  const product = (data: Record<string, unknown> = {}) =>
    unscopedDb.product.create({ data: { storeId: s.id, productTypeId: general.id, nameAr: "كوب", priceMinor: 5000, status: "active", ...data } });
  const mug = await product();
  const shoe = await product({ productTypeId: shoes.id, nameAr: "حذاء", priceMinor: 100000 });
  const v41 = await unscopedDb.productVariant.create({ data: { storeId: s.id, productId: shoe.id, attributeValues: { size: "41" }, stockQuantity: 2 } });
  const v42 = await unscopedDb.productVariant.create({ data: { storeId: s.id, productId: shoe.id, attributeValues: { size: "42" }, priceMinor: 110000, stockQuantity: 0 } });
  const delivery = await saveDeliveryMethod(owner, s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: damascus.id, fee: "3000" }] });
  const pickup = await saveDeliveryMethod(owner, s.id, { type: "pickup", nameAr: "استلام", active: true, cities: [] });
  return { s, other, owner, mug, shoe, v41, v42, delivery, pickup, damascus, aleppo, product };
}

const order = (o: Awaited<ReturnType<typeof setup>>, extra: Record<string, unknown> = {}) => ({
  name: "سارة",
  phone: PHONE,
  deliveryMethodId: o.delivery.id,
  cityId: o.damascus.id,
  address: "المزة، شارع 1",
  items: [{ productId: o.mug.id, qty: 2 }],
  ...extra,
});

describe("storefront product", () => {
  it("shows active products with only their active option values; hidden products are not found", async () => {
    const o = await setup();
    const p = await getStorefrontProduct(o.s.id, o.shoe.id);
    expect(p!.axes.map((a) => [a.key, a.options.map((x) => x.value)])).toEqual([["size", ["41", "42"]]]);
    expect(p!.variants.find((v) => v.id === o.v42.id)).toMatchObject({ priceMinor: 110000, inStock: false });
    expect(p!.inStock).toBe(true);
    const hidden = await o.product({ status: "hidden" });
    expect(await getStorefrontProduct(o.s.id, hidden.id)).toBeNull();
    expect(await getStorefrontProduct(o.other.id, o.mug.id)).toBeNull();
  });
});

describe("priceCart", () => {
  it("prices from the database and flags unavailable or short lines", async () => {
    const o = await setup();
    const hidden = await o.product({ status: "hidden" });
    const { lines, subtotalMinor } = await priceCart(o.s.id, [
      { productId: o.mug.id, qty: 3 },
      { productId: o.shoe.id, variantId: o.v41.id, qty: 5 },
      { productId: o.shoe.id, variantId: o.v42.id, qty: 1 },
      { productId: o.shoe.id, qty: 1 },
      { productId: hidden.id, qty: 1 },
    ]);
    expect(lines.map((l) => l.status)).toEqual(["ok", "insufficient", "unavailable", "unavailable", "unavailable"]);
    expect(lines[0].lineTotalMinor).toBe(15000);
    expect(lines[1]).toMatchObject({ available: 2, unitPriceMinor: 100000 });
    expect(subtotalMinor).toBe(15000 + 500000);
  });

  it("merges repeated lines so the stock check sees the whole quantity", async () => {
    const o = await setup();
    const { lines } = await priceCart(o.s.id, [
      { productId: o.shoe.id, variantId: o.v41.id, qty: 2 },
      { productId: o.shoe.id, variantId: o.v41.id, qty: 1 },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ qty: 3, status: "insufficient" });
  });

  it("treats another store's products as unavailable", async () => {
    const o = await setup();
    const { lines } = await priceCart(o.other.id, [{ productId: o.mug.id, qty: 1 }]);
    expect(lines[0].status).toBe("unavailable");
  });

  it("tracked stock on a product without options limits the quantity", async () => {
    const o = await setup();
    const p = await o.product({ trackStock: true, stockQuantity: 1 });
    const { lines } = await priceCart(o.s.id, [{ productId: p.id, qty: 2 }]);
    expect(lines[0]).toMatchObject({ status: "insufficient", available: 1 });
  });
});

describe("getCheckoutOptions", () => {
  it("lists active methods; delivery methods only with cities", async () => {
    const o = await setup();
    await saveDeliveryMethod(o.owner, o.s.id, { type: "courier", nameAr: "شحن", active: true, cities: [] });
    await saveDeliveryMethod(o.owner, o.s.id, { type: "pickup", nameAr: "مغلق", active: false, cities: [] });
    const { methods, cities } = await getCheckoutOptions(o.s.id);
    expect(methods.map((m) => m.nameAr)).toEqual(["توصيل", "استلام"]);
    expect(cities.map((c) => c.id)).toEqual([o.damascus.id]);
  });
});

describe("placeOrder", () => {
  it("creates the order with snapshots, server prices, fee and a sequential number", async () => {
    const o = await setup();
    const first = await placeOrder(o.s.slug, order(o, { items: [{ productId: o.mug.id, qty: 2 }, { productId: o.shoe.id, variantId: o.v41.id, qty: 1 }] }), "1.2.3.4");
    const second = await placeOrder(o.s.slug, order(o, { deliveryMethodId: o.pickup.id, cityId: null, address: "" }), "1.2.3.4");
    expect(second.orderNumber).toBe(first.orderNumber + 1);
    const db = scopedDb(o.s.id);
    const saved = await db.order.findFirstOrThrow({ where: { id: first.id }, include: { items: true, statusChanges: true } });
    expect(saved).toMatchObject({ customerPhone: "+963933123456", subtotalMinor: 110000, deliveryFeeMinor: 3000, totalMinor: 113000, status: "new" });
    expect(saved.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.items.map((i) => [i.nameAr, i.unitPriceMinor, i.quantity, i.lineTotalMinor])).toEqual([
      ["كوب", 5000, 2, 10000],
      ["حذاء", 100000, 1, 100000],
    ]);
    expect(saved.statusChanges.map((c) => c.toStatus)).toEqual(["new"]);
    const pickupOrder = await db.order.findFirstOrThrow({ where: { id: second.id } });
    expect(pickupOrder).toMatchObject({ cityId: null, addressDetails: null, deliveryFeeMinor: 0 });
    // Stock is not held until the store confirms.
    expect((await unscopedDb.productVariant.findUniqueOrThrow({ where: { id: o.v41.id } })).stockQuantity).toBe(2);
    expect(await unscopedDb.auditLog.count({ where: { action: "order.placed", storeId: o.s.id } })).toBe(2);
  });

  it.each([
    ["phone_invalid", { phone: "12" }],
    ["delivery_invalid", { deliveryMethodId: "nope" }],
    ["city_invalid", { cityId: null }],
    ["address_required", { address: "" }],
  ] as const)("refuses %s", async (code, extra) => {
    const o = await setup();
    await expect(placeOrder(o.s.slug, order(o, extra), null)).rejects.toMatchObject({ code });
  });

  it("refuses a city the method does not serve, and another store's delivery method", async () => {
    const o = await setup();
    await expect(placeOrder(o.s.slug, order(o, { cityId: o.aleppo.id }), null)).rejects.toMatchObject({ code: "city_invalid" });
    const otherOwner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: o.other.id } })).userId;
    const foreign = await saveDeliveryMethod(otherOwner, o.other.id, { type: "pickup", nameAr: "x", active: true, cities: [] });
    await expect(placeOrder(o.s.slug, order(o, { deliveryMethodId: foreign.id }), null)).rejects.toMatchObject({ code: "delivery_invalid" });
  });

  it("refuses changed carts: out of stock, too many, foreign or hidden products", async () => {
    const o = await setup();
    const foreign = await unscopedDb.product.create({
      data: { storeId: o.other.id, productTypeId: o.mug.productTypeId, nameAr: "x", priceMinor: 1, status: "active" },
    });
    for (const items of [
      [{ productId: o.shoe.id, variantId: o.v42.id, qty: 1 }],
      [{ productId: o.shoe.id, variantId: o.v41.id, qty: 3 }],
      [{ productId: foreign.id, qty: 1 }],
      [{ productId: o.shoe.id, variantId: null, qty: 1 }],
    ]) {
      await expect(placeOrder(o.s.slug, order(o, { items }), null)).rejects.toMatchObject({ code: "cart_changed" });
    }
    expect(await unscopedDb.order.count()).toBe(0);
  });

  it("refuses inactive stores and empty carts", async () => {
    const o = await setup();
    await unscopedDb.store.update({ where: { id: o.s.id }, data: { status: "suspended" } });
    await expect(placeOrder(o.s.slug, order(o), null)).rejects.toBeInstanceOf(OrderError);
    await expect(placeOrder("no-such-store", order(o), null)).rejects.toMatchObject({ code: "store_unavailable" });
    await expect(placeOrder(o.other.slug, order(o, { items: [] }), null)).rejects.toThrow();
  });

  it("rate limits per phone number", async () => {
    const o = await setup();
    for (let i = 0; i < ORDER_RATE_LIMITS.phone.limit; i++) await placeOrder(o.s.slug, order(o), `10.0.0.${i}`);
    await expect(placeOrder(o.s.slug, order(o), "10.0.1.1")).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("rate limits per IP", async () => {
    const o = await setup();
    for (let i = 0; i < ORDER_RATE_LIMITS.ip.limit; i++) await placeOrder(o.s.slug, order(o, { phone: `09331234${String(i).padStart(2, "0")}` }), "9.9.9.9");
    await expect(placeOrder(o.s.slug, order(o, { phone: "0944123456" }), "9.9.9.9")).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("confirmation is only found in the order's own store", async () => {
    const o = await setup();
    const { id } = await placeOrder(o.s.slug, order(o), null);
    expect((await getOrderConfirmation(o.s.id, id))?.totalMinor).toBe(13000);
    expect(await getOrderConfirmation(o.other.id, id)).toBeNull();
  });
});
