import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { normalizePhone } from "@/server/lib/phone";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { cartItemsSchema, priceCart } from "./cart";

export type OrderErrorCode =
  | "store_unavailable"
  | "cart_empty"
  | "cart_changed"
  | "phone_invalid"
  | "delivery_invalid"
  | "city_invalid"
  | "address_required"
  | "rate_limited";

export class OrderError extends Error {
  constructor(
    public readonly code: OrderErrorCode,
    public readonly field?: string,
  ) {
    super(code);
    this.name = "OrderError";
  }
}

/** Per IP: 10 orders an hour; per phone number in one store: 5 an hour. */
export const ORDER_RATE_LIMITS = { ip: { limit: 10, windowSec: 3600 }, phone: { limit: 5, windowSec: 3600 } };

export const placeOrderSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(1).max(30),
  deliveryMethodId: z.string().min(1).max(40),
  cityId: z.string().min(1).max(40).nullable().optional(),
  address: z.string().trim().max(300).optional().transform((v) => v || null),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
  items: cartItemsSchema.min(1),
  locale: z.enum(["ar", "en"]).default("ar"),
});
export type PlaceOrderInput = z.input<typeof placeOrderSchema>;

export function hashIp(ip: string | null | undefined): string | null {
  return ip ? createHash("sha256").update(ip + env.AUDIT_SALT).digest("hex") : null;
}

/** Delivery methods a customer may pick, with the cities each serves and their fees. */
export async function getCheckoutOptions(storeId: string) {
  const db = scopedDb(storeId);
  const methods = await db.deliveryMethod.findMany({
    where: { active: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { storeCities: { select: { cityId: true, feeMinor: true } } },
  });
  const cityIds = [...new Set(methods.flatMap((m) => m.storeCities.map((c) => c.cityId)))];
  const cities = await db.city.findMany({
    where: { id: { in: cityIds }, enabled: true },
    orderBy: [{ sortOrder: "asc" }, { nameAr: "asc" }],
    select: { id: true, nameAr: true, nameEn: true },
  });
  const enabled = new Set(cities.map((c) => c.id));
  return {
    methods: methods
      .map((m) => ({
        id: m.id,
        type: m.type,
        nameAr: m.nameAr,
        nameEn: m.nameEn,
        cities: m.storeCities.filter((c) => enabled.has(c.cityId)),
      }))
      .filter((m) => m.type === "pickup" || m.cities.length > 0),
    cities,
  };
}

/**
 * Places a customer order in an active store. Everything is re-checked on the server: prices come
 * from the database, items must be active and in stock, the delivery method and city must belong
 * to the store. Stock is not held here; it is deducted when the store confirms the order.
 */
export async function placeOrder(storeSlug: string, input: PlaceOrderInput, ip: string | null) {
  const store = await unscopedDb.store.findUnique({
    where: { slug: storeSlug.trim().toLowerCase() },
    include: { country: true },
  });
  if (!store || store.status !== "active") throw new OrderError("store_unavailable");
  const data = placeOrderSchema.parse(input);

  const phone = normalizePhone(data.phone, store.country.isoCode);
  if (!phone) throw new OrderError("phone_invalid", "phone");

  const options = await getCheckoutOptions(store.id);
  const method = options.methods.find((m) => m.id === data.deliveryMethodId);
  if (!method) throw new OrderError("delivery_invalid", "deliveryMethodId");
  let cityId: string | null = null;
  let deliveryFeeMinor = 0;
  if (method.type !== "pickup") {
    const city = method.cities.find((c) => c.cityId === data.cityId);
    if (!city) throw new OrderError("city_invalid", "cityId");
    cityId = city.cityId;
    deliveryFeeMinor = city.feeMinor;
    if (!data.address) throw new OrderError("address_required", "address");
  }

  const { lines, subtotalMinor, discountMinor, itemsTotalMinor } = await priceCart(store.id, data.items);
  if (lines.length === 0) throw new OrderError("cart_empty");
  if (lines.some((l) => l.status !== "ok")) throw new OrderError("cart_changed");

  const ipHash = hashIp(ip);
  const ipOk = ipHash
    ? checkRateLimit(`order:ip:${ipHash}`, ORDER_RATE_LIMITS.ip.limit, ORDER_RATE_LIMITS.ip.windowSec)
    : checkRateLimit("order:ip:unknown", ORDER_RATE_LIMITS.ip.limit * 10, ORDER_RATE_LIMITS.ip.windowSec);
  const phoneOk = checkRateLimit(`order:phone:${store.id}:${phone}`, ORDER_RATE_LIMITS.phone.limit, ORDER_RATE_LIMITS.phone.windowSec);
  if (!ipOk || !phoneOk) throw new OrderError("rate_limited");

  // The counter lives on the platform's Store row: one atomic increment reserves the number.
  const counter = await unscopedDb.store.update({
    where: { id: store.id },
    data: { nextOrderNumber: { increment: 1 } },
    select: { nextOrderNumber: true },
  });
  const orderNumber = counter.nextOrderNumber - 1;

  const db = scopedDb(store.id);
  const order = await db.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        orderNumber,
        customerName: data.name,
        customerPhone: phone,
        deliveryMethodId: method.id,
        cityId,
        addressDetails: method.type === "pickup" ? null : data.address,
        customerNote: data.note,
        subtotalMinor,
        discountMinor,
        deliveryFeeMinor,
        totalMinor: itemsTotalMinor + deliveryFeeMinor,
        currencyId: store.currencyId,
        locale: data.locale,
        ipHash,
      },
      select: { id: true, orderNumber: true, totalMinor: true },
    });
    await tx.orderItem.createMany({
      data: lines.map((l) => ({
        orderId: created.id,
        productId: l.productId,
        variantId: l.variantId,
        nameAr: l.name.ar,
        nameEn: l.name.en,
        attributesSnapshot: { values: l.attributes, labels: l.optionLabel } as Prisma.InputJsonValue,
        imageUrl: l.imageUrl,
        unitPriceMinor: l.unitPriceMinor,
        offerId: l.offer?.id ?? null,
        discountedUnitMinor: l.discountedUnitMinor,
        quantity: l.qty,
        lineTotalMinor: l.lineTotalMinor,
      })),
    });
    await tx.orderStatusChange.create({ data: { orderId: created.id, toStatus: "new" } });
    return created;
  });

  await recordAudit({
    actorId: null,
    storeId: store.id,
    action: "order.placed",
    targetType: "order",
    targetId: order.id,
    after: { orderNumber, totalMinor: order.totalMinor, items: lines.length },
    ip: ip ?? undefined,
  });
  return { id: order.id, orderNumber: order.orderNumber, storeId: store.id };
}

/** What the confirmation page shows: only for the order id the customer just received. */
export async function getOrderConfirmation(storeId: string, orderId: string) {
  const db = scopedDb(storeId);
  const o = await db.order.findFirst({
    where: { id: orderId },
    select: { id: true, orderNumber: true, customerPhone: true, totalMinor: true, deliveryFeeMinor: true, subtotalMinor: true, createdAt: true },
  });
  if (!o || Date.now() - o.createdAt.getTime() > 24 * 3600 * 1000) return null;
  return o;
}
