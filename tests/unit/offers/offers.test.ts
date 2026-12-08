import { beforeEach, describe, expect, it } from "vitest";
import { applyOffer } from "@/lib/offer-math";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { parseLocalDateTime, toLocalInput } from "@/server/lib/datetime";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { deleteOffer, listOffers, offerStatus, rangesOverlap, saveOffer, setOfferActive, type OfferInput } from "@/server/offers/offers";
import { getRunningOffers, listOfferBanners } from "@/server/offers/pricing";
import { listStorefrontProducts } from "@/server/catalog/products";
import { getStorefrontProduct } from "@/server/shop/catalog";
import { priceCart } from "@/server/shop/cart";
import { placeOrder } from "@/server/shop/orders";
import { saveDeliveryMethod } from "@/server/stores/delivery";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

const local = (offsetHours: number) => toLocalInput(new Date(Date.now() + offsetHours * 3600_000));

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const general = await unscopedDb.productType.findFirstOrThrow({ where: { key: "general" } });
  const men = await unscopedDb.category.create({ data: { storeId: s.id, nameAr: "رجالي" } });
  const menShoes = await unscopedDb.category.create({ data: { storeId: s.id, nameAr: "أحذية رجالية", parentId: men.id } });
  const product = async (nameAr: string, priceMinor: number, categoryId?: string) => {
    const p = await unscopedDb.product.create({ data: { storeId: s.id, productTypeId: general.id, nameAr, priceMinor, status: "active" } });
    if (categoryId) await unscopedDb.productCategory.create({ data: { storeId: s.id, productId: p.id, categoryId } });
    return p;
  };
  const shoe = await product("حذاء", 100000, menShoes.id);
  const shirt = await product("قميص", 40000, men.id);
  const mug = await product("كوب", 5000);
  const base = (extra: Partial<OfferInput>): OfferInput => ({ nameAr: "عرض", type: "percentage", value: "10", target: "all_products", startsAt: local(-1), ...extra });
  return { s, other, owner, men, menShoes, shoe, shirt, mug, base };
}

describe("offer maths and dates", () => {
  it("applies percentage and fixed discounts, never below zero", () => {
    expect(applyOffer(100000, { type: "percentage", percentOff: 15, amountOffMinor: null })).toBe(85000);
    expect(applyOffer(999, { type: "percentage", percentOff: 33, amountOffMinor: null })).toBe(669);
    expect(applyOffer(5000, { type: "fixed_amount", percentOff: null, amountOffMinor: 7000 })).toBe(0);
    expect(applyOffer(5000, null)).toBe(5000);
  });

  it("reads datetime-local values in Damascus time", () => {
    expect(parseLocalDateTime("2026-12-24T09:00")!.toISOString()).toBe("2026-12-24T06:00:00.000Z");
    expect(toLocalInput(new Date("2026-12-24T06:00:00Z"))).toBe("2026-12-24T09:00");
    expect(parseLocalDateTime("24/12/2026")).toBeNull();
  });

  it("overlap only counts from now on", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const d = (s: string) => new Date(s);
    expect(rangesOverlap({ startsAt: d("2026-05-01"), endsAt: d("2026-07-01") }, { startsAt: d("2026-06-15"), endsAt: null }, now)).toBe(true);
    expect(rangesOverlap({ startsAt: d("2026-06-02"), endsAt: d("2026-06-10") }, { startsAt: d("2026-06-10"), endsAt: null }, now)).toBe(false);
    expect(offerStatus({ active: true, startsAt: d("2026-06-02"), endsAt: null }, now)).toBe("scheduled");
    expect(offerStatus({ active: false, startsAt: d("2026-05-02"), endsAt: null }, now)).toBe("paused");
    expect(offerStatus({ active: true, startsAt: d("2026-05-02"), endsAt: d("2026-05-30") }, now)).toBe("ended");
  });
});

describe("saveOffer validation", () => {
  it.each([
    ["value_invalid", { value: "0" }],
    ["value_invalid", { value: "120" }],
    ["value_invalid", { type: "fixed_amount", value: "abc" }],
    ["dates_invalid", { endsAt: local(-2) }],
    ["dates_invalid", { startsAt: "tomorrow" }],
    ["targets_invalid", { target: "categories", categoryIds: [] }],
  ] as const)("refuses %s", async (code, extra) => {
    const o = await setup();
    await expect(saveOffer(o.owner, o.s.id, o.base(extra as Partial<OfferInput>))).rejects.toMatchObject({ code });
  });

  it("refuses another store's products, categories and banner images", async () => {
    const o = await setup();
    await expect(saveOffer(o.owner, o.other.id, o.base({ target: "products", productIds: [o.mug.id] }))).rejects.toMatchObject({ code: "targets_invalid" });
    await expect(saveOffer(o.owner, o.other.id, o.base({ target: "categories", categoryIds: [o.men.id] }))).rejects.toMatchObject({ code: "targets_invalid" });
    await expect(saveOffer(o.owner, o.s.id, o.base({ bannerUrl: "https://evil.test/x.webp" }))).rejects.toMatchObject({ code: "image_invalid" });
  });

  it("parses Arabic digits and amounts with thousands separators", async () => {
    const o = await setup();
    const a = await saveOffer(o.owner, o.s.id, o.base({ value: "٢٠٪" }));
    expect((await scopedDb(o.s.id).offer.findFirstOrThrow({ where: { id: (a as { id: string }).id } })).percentOff).toBe(20);
    const b = await saveOffer(o.owner, o.s.id, o.base({ type: "fixed_amount", value: "5,000", startsAt: local(100) }));
    expect(b.status).toBe("conflicts");
  });
});

describe("one offer per item", () => {
  it("asks before saving an overlapping offer, then moves items out of the old one", async () => {
    const o = await setup();
    const store = await saveOffer(o.owner, o.s.id, o.base({ nameAr: "كل المتجر" }));
    const res = await saveOffer(o.owner, o.s.id, o.base({ nameAr: "رجالي", value: "30", target: "categories", categoryIds: [o.men.id] }));
    expect(res.status).toBe("conflicts");
    if (res.status !== "conflicts") return;
    expect(res.conflicts.map((c) => c.nameAr).sort()).toEqual(["حذاء", "قميص"]);
    expect(await scopedDb(o.s.id).offer.count()).toBe(1);

    await saveOffer(o.owner, o.s.id, o.base({ nameAr: "رجالي", value: "30", target: "categories", categoryIds: [o.men.id], resolve: "move" }));
    const { lines } = await priceCart(o.s.id, [{ productId: o.shoe.id, qty: 1 }, { productId: o.mug.id, qty: 1 }]);
    expect(lines.map((l) => [l.discountedUnitMinor, l.offer?.nameAr])).toEqual([
      [70000, "رجالي"],
      [4500, "كل المتجر"],
    ]);
    const list = await listOffers(o.s.id);
    expect(list.find((x) => x.id === (store as { id: string }).id)!.excludedCount).toBe(2);
  });

  it("keep: the new offer leaves out items already in another offer", async () => {
    const o = await setup();
    await saveOffer(o.owner, o.s.id, o.base({ nameAr: "أحذية", target: "products", productIds: [o.shoe.id], value: "50" }));
    const res = await saveOffer(o.owner, o.s.id, o.base({ nameAr: "كل المتجر", resolve: "keep" }));
    expect(res.status).toBe("saved");
    const { lines } = await priceCart(o.s.id, [{ productId: o.shoe.id, qty: 1 }, { productId: o.shirt.id, qty: 1 }]);
    expect(lines.map((l) => l.offer?.nameAr)).toEqual(["أحذية", "كل المتجر"]);
  });

  it("offers at different times do not conflict; resuming a paused offer that now overlaps is refused", async () => {
    const o = await setup();
    const first = await saveOffer(o.owner, o.s.id, o.base({ nameAr: "الأسبوع", endsAt: local(24) }));
    expect((await saveOffer(o.owner, o.s.id, o.base({ nameAr: "لاحقًا", startsAt: local(48) }))).status).toBe("saved");
    const id = (first as { id: string }).id;
    await setOfferActive(o.owner, o.s.id, id, false);
    expect((await saveOffer(o.owner, o.s.id, o.base({ nameAr: "الآن", endsAt: local(10) }))).status).toBe("saved");
    await expect(setOfferActive(o.owner, o.s.id, id, true)).rejects.toMatchObject({ code: "overlaps" });
  });
});

describe("offers in the shop", () => {
  it("storefront list, product page and banners show running offers only", async () => {
    const o = await setup();
    await saveOffer(o.owner, o.s.id, o.base({ nameAr: "عرض العيد", target: "products", productIds: [o.shoe.id], value: "25", occasionAr: "عروض العيد", showBanner: true }));
    await saveOffer(o.owner, o.s.id, o.base({ nameAr: "مستقبلي", target: "products", productIds: [o.mug.id], startsAt: local(5), showBanner: true }));
    const list = await listStorefrontProducts(o.s.id);
    expect(list.find((p) => p.id === o.shoe.id)!.offer).toMatchObject({ percentOff: 25 });
    expect(list.find((p) => p.id === o.mug.id)!.offer).toBeNull();
    expect((await getStorefrontProduct(o.s.id, o.shoe.id))!.offer).toMatchObject({ nameAr: "عرض العيد" });
    expect((await listOfferBanners(o.s.id)).map((b) => b.occasionAr)).toEqual(["عروض العيد"]);
    expect(await getRunningOffers(o.other.id)).toEqual([]);
  });

  it("orders record the discount, the offer and the discounted line totals", async () => {
    const o = await setup();
    const city = await unscopedDb.city.findFirstOrThrow({ orderBy: { sortOrder: "asc" } });
    const m = await saveDeliveryMethod(o.owner, o.s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: city.id, fee: "2000" }] });
    const offer = await saveOffer(o.owner, o.s.id, o.base({ target: "products", productIds: [o.shoe.id], type: "fixed_amount", value: "15000" }));
    const placed = await placeOrder(o.s.slug, { name: "سارة", phone: "0933123456", deliveryMethodId: m.id, cityId: city.id, address: "المزة", items: [{ productId: o.shoe.id, qty: 2 }, { productId: o.mug.id, qty: 1 }] }, null);
    const order = await scopedDb(o.s.id).order.findFirstOrThrow({ where: { id: placed.id }, include: { items: { orderBy: { nameAr: "asc" } } } });
    expect(order).toMatchObject({ subtotalMinor: 205000, discountMinor: 30000, deliveryFeeMinor: 2000, totalMinor: 177000 });
    expect(order.items.map((i) => [i.nameAr, i.unitPriceMinor, i.discountedUnitMinor, i.lineTotalMinor, i.offerId])).toEqual([
      ["حذاء", 100000, 85000, 170000, (offer as { id: string }).id],
      ["كوب", 5000, 5000, 5000, null],
    ]);
    // Deleting the offer keeps the order's prices.
    await deleteOffer(o.owner, o.s.id, (offer as { id: string }).id);
    expect((await scopedDb(o.s.id).order.findFirstOrThrow({ where: { id: placed.id } })).totalMinor).toBe(177000);
  });

  it("plans without the offers feature ignore offers", async () => {
    const o = await setup();
    await saveOffer(o.owner, o.s.id, o.base({}));
    const plan = await unscopedDb.store.findUniqueOrThrow({ where: { id: o.s.id }, select: { planId: true } });
    const p = await unscopedDb.plan.findUniqueOrThrow({ where: { id: plan.planId } });
    await unscopedDb.plan.update({ where: { id: p.id }, data: { features: p.features.filter((f) => f !== "offers") } });
    try {
      expect(await getRunningOffers(o.s.id)).toEqual([]);
      await expect(saveOffer(o.owner, o.s.id, o.base({}))).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      // The seeded plan is shared by every test.
      await unscopedDb.plan.update({ where: { id: p.id }, data: { features: p.features } });
    }
  });
});
