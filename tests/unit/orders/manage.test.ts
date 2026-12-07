import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { changeOrderStatus, countNewOrders, getOrder, listOrders, nextStatuses } from "@/server/orders/manage";
import { placeOrder } from "@/server/shop/orders";
import { saveDeliveryMethod } from "@/server/stores/delivery";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const otherOwner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: other.id } })).userId;
  const general = await unscopedDb.productType.findFirstOrThrow({ where: { key: "general" } });
  const shoes = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
  const city = await unscopedDb.city.findFirstOrThrow({ orderBy: { sortOrder: "asc" } });
  const mug = await unscopedDb.product.create({
    data: { storeId: s.id, productTypeId: general.id, nameAr: "كوب", priceMinor: 5000, status: "active", trackStock: true, stockQuantity: 3 },
  });
  const pen = await unscopedDb.product.create({ data: { storeId: s.id, productTypeId: general.id, nameAr: "قلم", priceMinor: 1000, status: "active" } });
  const shoe = await unscopedDb.product.create({ data: { storeId: s.id, productTypeId: shoes.id, nameAr: "حذاء", priceMinor: 100000, status: "active" } });
  const v41 = await unscopedDb.productVariant.create({ data: { storeId: s.id, productId: shoe.id, attributeValues: { size: "41" }, stockQuantity: 2 } });
  const delivery = await saveDeliveryMethod(owner, s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: city.id, fee: "3000" }] });
  const pickup = await saveDeliveryMethod(owner, s.id, { type: "pickup", nameAr: "استلام", active: true, cities: [] });
  let n = 0;
  const place = (items: { productId: string; variantId?: string; qty: number }[], method: "delivery" | "pickup" = "delivery") =>
    placeOrder(
      s.slug,
      {
        name: "سارة",
        phone: `09331234${String(n++).padStart(2, "0")}`,
        deliveryMethodId: method === "delivery" ? delivery.id : pickup.id,
        cityId: method === "delivery" ? city.id : null,
        address: "المزة",
        items,
      },
      null,
    );
  return { s, other, owner, otherOwner, mug, pen, shoe, v41, place };
}

const stock = async (o: Awaited<ReturnType<typeof setup>>) => ({
  mug: (await unscopedDb.product.findUniqueOrThrow({ where: { id: o.mug.id } })).stockQuantity,
  v41: (await unscopedDb.productVariant.findUniqueOrThrow({ where: { id: o.v41.id } })).stockQuantity,
});

describe("nextStatuses", () => {
  it("follows the flow, by delivery type", () => {
    expect(nextStatuses("new", "pickup")).toEqual(["confirmed", "cancelled"]);
    expect(nextStatuses("confirmed", "pickup")).toEqual(["preparing", "ready_for_pickup", "cancelled"]);
    expect(nextStatuses("preparing", "store_delivery")).toEqual(["out_for_delivery", "cancelled"]);
    expect(nextStatuses("out_for_delivery", "courier")).toEqual(["completed", "cancelled"]);
    expect(nextStatuses("completed", "courier")).toEqual([]);
    expect(nextStatuses("cancelled", "pickup")).toEqual([]);
  });
});

describe("order list", () => {
  it("lists open orders with new first, counts new ones, and keeps stores apart", async () => {
    const o = await setup();
    const a = await o.place([{ productId: o.pen.id, qty: 1 }]);
    const b = await o.place([{ productId: o.pen.id, qty: 2 }]);
    await changeOrderStatus(o.owner, o.s.id, a.id, { to: "confirmed" });
    expect((await listOrders(o.s.id)).map((x) => x.id)).toEqual([b.id, a.id]);
    expect(await countNewOrders(o.s.id)).toBe(1);
    expect(await listOrders(o.other.id)).toEqual([]);
    expect(await getOrder(o.other.id, a.id)).toBeNull();
    await changeOrderStatus(o.owner, o.s.id, b.id, { to: "cancelled", reason: "رقم خاطئ" });
    expect((await listOrders(o.s.id, "cancelled")).map((x) => x.id)).toEqual([b.id]);
  });
});

describe("changeOrderStatus", () => {
  it("deducts stock on confirm and returns it when a confirmed order is cancelled", async () => {
    const o = await setup();
    const { id } = await o.place([
      { productId: o.mug.id, qty: 2 },
      { productId: o.shoe.id, variantId: o.v41.id, qty: 1 },
      { productId: o.pen.id, qty: 5 },
    ]);
    expect(await stock(o)).toEqual({ mug: 3, v41: 2 });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "confirmed" });
    expect(await stock(o)).toEqual({ mug: 1, v41: 1 });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "preparing" });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "cancelled", reason: "الزبون ألغى" });
    expect(await stock(o)).toEqual({ mug: 3, v41: 2 });
    const order = await getOrder(o.s.id, id);
    expect(order!.cancelReason).toBe("الزبون ألغى");
    expect(order!.statusChanges.map((c) => [c.fromStatus, c.toStatus])).toEqual([
      [null, "new"],
      ["new", "confirmed"],
      ["confirmed", "preparing"],
      ["preparing", "cancelled"],
    ]);
    expect(order!.statusChanges[1].byName).toMatch(/^Owner /);
    expect(await unscopedDb.auditLog.count({ where: { action: "order.status_changed", storeId: o.s.id } })).toBe(3);
  });

  it("cancelling a new order leaves stock alone", async () => {
    const o = await setup();
    const { id } = await o.place([{ productId: o.mug.id, qty: 2 }]);
    await changeOrderStatus(o.owner, o.s.id, id, { to: "cancelled", reason: "تجربة" });
    expect((await stock(o)).mug).toBe(3);
  });

  it("warns before confirming when stock ran out meanwhile", async () => {
    const o = await setup();
    const first = await o.place([{ productId: o.mug.id, qty: 2 }]);
    const second = await o.place([{ productId: o.mug.id, qty: 2 }]);
    await changeOrderStatus(o.owner, o.s.id, first.id, { to: "confirmed" });
    const order = await getOrder(o.s.id, second.id);
    expect(order!.stockWarnings).toEqual([{ nameAr: "كوب", nameEn: null, available: 1 }]);
    await changeOrderStatus(o.owner, o.s.id, second.id, { to: "confirmed" });
    expect((await stock(o)).mug).toBe(-1);
  });

  it("refuses skipped steps, pickup/delivery mix-ups, finished orders and missing reasons", async () => {
    const o = await setup();
    const { id } = await o.place([{ productId: o.pen.id, qty: 1 }], "pickup");
    await expect(changeOrderStatus(o.owner, o.s.id, id, { to: "completed" })).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(changeOrderStatus(o.owner, o.s.id, id, { to: "cancelled" })).rejects.toMatchObject({ code: "reason_required" });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "confirmed" });
    await expect(changeOrderStatus(o.owner, o.s.id, id, { to: "out_for_delivery" })).rejects.toMatchObject({ code: "invalid_transition" });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "ready_for_pickup" });
    await changeOrderStatus(o.owner, o.s.id, id, { to: "completed" });
    await expect(changeOrderStatus(o.owner, o.s.id, id, { to: "cancelled", reason: "متأخر" })).rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("another store cannot change the order", async () => {
    const o = await setup();
    const { id } = await o.place([{ productId: o.mug.id, qty: 1 }]);
    await expect(changeOrderStatus(o.otherOwner, o.other.id, id, { to: "confirmed" })).rejects.toMatchObject({ code: "not_found" });
    expect((await stock(o)).mug).toBe(3);
  });

  it("two people confirming at once deduct stock only once", async () => {
    const o = await setup();
    const { id } = await o.place([{ productId: o.mug.id, qty: 1 }]);
    const results = await Promise.allSettled([
      changeOrderStatus(o.owner, o.s.id, id, { to: "confirmed" }),
      changeOrderStatus(o.owner, o.s.id, id, { to: "confirmed" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await stock(o)).mug).toBe(2);
  });
});
