import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { getVapidKeys, isPushServiceUrl, resetVapidCache, savePushSubscription, removePushSubscription, sendStorePush, setPushSender } from "@/server/notifications/push";
import { getNewOrdersState, notifyNewOrder } from "@/server/orders/alerts";
import { placeOrder } from "@/server/shop/orders";
import { saveDeliveryMethod } from "@/server/stores/delivery";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

type Sent = { endpoint: string; payload: Record<string, string> };
let sent: Sent[] = [];
let failWith: Record<string, number> = {};

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
  resetVapidCache();
  sent = [];
  failWith = {};
  setPushSender(async (sub, payload) => {
    if (failWith[sub.endpoint]) throw Object.assign(new Error("push"), { statusCode: failWith[sub.endpoint] });
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
});
afterEach(() => setPushSender(null));

const sub = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "p256dh-key-value", auth: "auth-key-1" } });

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const otherOwner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: other.id } })).userId;
  return { s, other, owner, otherOwner };
}

describe("VAPID keys", () => {
  it("are created once and kept", async () => {
    const a = await getVapidKeys();
    resetVapidCache();
    const b = await getVapidKeys();
    expect(b).toEqual(a);
    expect(a.publicKey.length).toBeGreaterThan(40);
    expect(await unscopedDb.platformSetting.count({ where: { key: "vapidKeys" } })).toBe(1);
  });
});

describe("subscriptions", () => {
  it("sends only to the store's own browsers, and to one member when asked", async () => {
    const o = await setup();
    await savePushSubscription(o.owner, o.s.id, sub(1));
    await savePushSubscription(o.otherOwner, o.other.id, sub(2));
    expect(await sendStorePush(o.s.id, { title: "t", body: "b", url: "https://x.test", tag: "t" })).toBe(1);
    expect(sent.map((x) => x.endpoint)).toEqual([sub(1).endpoint]);
    expect(await sendStorePush(o.s.id, { title: "t", body: "b", url: "u", tag: "t" }, { userId: o.otherOwner })).toBe(0);
  });

  it("an endpoint belongs to one browser: saving it again moves it", async () => {
    const o = await setup();
    await savePushSubscription(o.owner, o.s.id, sub(1));
    await savePushSubscription(o.otherOwner, o.other.id, sub(1));
    expect(await unscopedDb.pushSubscription.findMany({ select: { storeId: true } })).toEqual([{ storeId: o.other.id }]);
  });

  it("accepts only the browsers' push services", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-db5p.notify.windows.com/w/?token=x"])
      expect(isPushServiceUrl(ok)).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://evil.test/x", "https://fcm.googleapis.com.evil.test/x", "https://localhost/x", "https://169.254.169.254/x", "not a url"])
      expect(isPushServiceUrl(bad)).toBe(false);
  });

  it("refuses other endpoints and only removes within the store", async () => {
    const o = await setup();
    await expect(savePushSubscription(o.owner, o.s.id, { ...sub(1), endpoint: "https://evil.test/1" })).rejects.toThrow();
    await savePushSubscription(o.owner, o.s.id, sub(1));
    await removePushSubscription(o.other.id, sub(1).endpoint);
    expect(await unscopedDb.pushSubscription.count()).toBe(1);
    await removePushSubscription(o.s.id, sub(1).endpoint);
    expect(await unscopedDb.pushSubscription.count()).toBe(0);
  });

  it("drops browsers that unsubscribed (410) and keeps others on temporary errors", async () => {
    const o = await setup();
    await savePushSubscription(o.owner, o.s.id, sub(1));
    await savePushSubscription(o.owner, o.s.id, sub(2));
    failWith = { [sub(1).endpoint]: 410, [sub(2).endpoint]: 500 };
    expect(await sendStorePush(o.s.id, { title: "t", body: "b", url: "u", tag: "t" })).toBe(0);
    expect((await unscopedDb.pushSubscription.findMany()).map((x) => x.endpoint)).toEqual([sub(2).endpoint]);
  });
});

describe("new order alerts", () => {
  it("notifies the store in its language and reports the newest new order", async () => {
    const o = await setup();
    const city = await unscopedDb.city.findFirstOrThrow({ orderBy: { sortOrder: "asc" } });
    const type = await unscopedDb.productType.findFirstOrThrow({ where: { key: "general" } });
    const p = await unscopedDb.product.create({ data: { storeId: o.s.id, productTypeId: type.id, nameAr: "كوب", priceMinor: 5000, status: "active" } });
    const m = await saveDeliveryMethod(o.owner, o.s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: city.id, fee: "1000" }] });
    await savePushSubscription(o.owner, o.s.id, sub(1));
    expect(await getNewOrdersState(o.s.id)).toEqual({ count: 0, latest: null });
    const placed = await placeOrder(o.s.slug, { name: "سارة", phone: "0933123456", deliveryMethodId: m.id, cityId: city.id, address: "المزة", items: [{ productId: p.id, qty: 2 }] }, null);
    await notifyNewOrder(o.s.id, placed.id);
    expect(sent[0].payload).toMatchObject({ title: "طلب جديد #1001", body: "سارة · 11,000 ل.س", tag: `order-${placed.id}` });
    expect(sent[0].payload.url).toMatch(new RegExp(`/orders/${placed.id}$`));
    expect(await getNewOrdersState(o.s.id)).toMatchObject({ count: 1, latest: { orderNumber: 1001, customerName: "سارة" } });
    expect(await getNewOrdersState(o.other.id)).toEqual({ count: 0, latest: null });
  });
});
