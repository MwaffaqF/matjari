import "server-only";
import { z } from "zod";
import type { OrderStatus } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";

export type { OrderStatus };

export type ManageOrderErrorCode = "not_found" | "invalid_transition" | "reason_required" | "order_changed";

export class ManageOrderError extends Error {
  constructor(public readonly code: ManageOrderErrorCode) {
    super(code);
    this.name = "ManageOrderError";
  }
}

export const ORDER_TABS = ["open", "completed", "cancelled"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

const OPEN_STATUSES: OrderStatus[] = ["new", "confirmed", "preparing", "out_for_delivery", "ready_for_pickup"];

/** Allowed next statuses. Cancelling is possible from any state before completion. */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["preparing", "out_for_delivery", "ready_for_pickup", "cancelled"],
  preparing: ["out_for_delivery", "ready_for_pickup", "cancelled"],
  out_for_delivery: ["completed", "cancelled"],
  ready_for_pickup: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/** Statuses after which stock has been deducted (returned if the order is cancelled). */
const STOCK_TAKEN: OrderStatus[] = ["confirmed", "preparing", "out_for_delivery", "ready_for_pickup"];

/** Next statuses offered for an order, by delivery type (pickup orders are never "out for delivery"). */
export function nextStatuses(status: OrderStatus, deliveryType: "pickup" | "store_delivery" | "courier"): OrderStatus[] {
  return TRANSITIONS[status].filter((s) => (deliveryType === "pickup" ? s !== "out_for_delivery" : s !== "ready_for_pickup"));
}

export async function countNewOrders(storeId: string): Promise<number> {
  return scopedDb(storeId).order.count({ where: { status: "new" } });
}

/** Orders in a tab. Open orders list new ones first; every tab is newest first. */
export async function listOrders(storeId: string, tab: OrderTab = "open") {
  const db = scopedDb(storeId);
  const where = tab === "open" ? { status: { in: OPEN_STATUSES } } : { status: tab };
  const orders = await db.order.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      orderNumber: true,
      customerName: true,
      status: true,
      totalMinor: true,
      createdAt: true,
      _count: { select: { items: true } },
    },
  });
  const list = orders.map(({ _count, ...o }) => ({ ...o, itemCount: _count.items }));
  return tab === "open" ? [...list.filter((o) => o.status === "new"), ...list.filter((o) => o.status !== "new")] : list;
}

type StockTarget = { kind: "variant" | "product"; id: string; qty: number; available: number };

/** Items whose stock is tracked, with what each would take and what is available now. */
async function stockTargets(db: ScopedDb | ScopedTransactionClient, items: { productId: string | null; variantId: string | null; quantity: number }[]) {
  const variantIds = items.flatMap((i) => (i.variantId ? [i.variantId] : []));
  const productIds = items.flatMap((i) => (!i.variantId && i.productId ? [i.productId] : []));
  const [variants, products] = await Promise.all([
    db.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true, stockQuantity: true } }),
    db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, trackStock: true, stockQuantity: true } }),
  ]);
  const targets: StockTarget[] = [];
  for (const i of items) {
    if (i.variantId) {
      const v = variants.find((x) => x.id === i.variantId);
      if (v && v.stockQuantity !== null) targets.push({ kind: "variant", id: v.id, qty: i.quantity, available: v.stockQuantity });
    } else if (i.productId) {
      const p = products.find((x) => x.id === i.productId);
      if (p?.trackStock) targets.push({ kind: "product", id: p.id, qty: i.quantity, available: p.stockQuantity ?? 0 });
    }
  }
  return targets;
}
type ScopedDb = ReturnType<typeof scopedDb>;

/** One order with everything the detail screen shows. */
export async function getOrder(storeId: string, orderId: string) {
  const db = scopedDb(storeId);
  const order = await db.order.findFirst({
    where: { id: orderId },
    include: {
      items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      statusChanges: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      deliveryMethod: { select: { type: true, nameAr: true, nameEn: true } },
    },
  });
  if (!order) return null;
  const [city, currency, targets] = await Promise.all([
    order.cityId ? db.city.findUnique({ where: { id: order.cityId }, select: { nameAr: true, nameEn: true } }) : null,
    db.currency.findUniqueOrThrow({ where: { id: order.currencyId } }),
    order.status === "new" ? stockTargets(db, order.items) : Promise.resolve([]),
  ]);
  const userIds = [...new Set(order.statusChanges.flatMap((c) => (c.byUserId ? [c.byUserId] : [])))];
  // Only members of this store are named; anyone else (e.g. platform support) shows without a name.
  const members = userIds.length
    ? await db.storeMember.findMany({ where: { userId: { in: userIds } }, select: { userId: true } })
    : [];
  const users = members.length
    ? await unscopedDb.user.findMany({ where: { id: { in: members.map((m) => m.userId) } }, select: { id: true, name: true } })
    : [];
  const short = targets.filter((t) => t.available < t.qty);
  const stockWarnings = order.items
    .filter((i) => short.some((t) => t.id === (i.variantId ?? i.productId)))
    .map((i) => ({ nameAr: i.nameAr, nameEn: i.nameEn, available: Math.max(0, short.find((t) => t.id === (i.variantId ?? i.productId))!.available) }));
  return {
    ...order,
    city,
    currency,
    stockWarnings,
    next: nextStatuses(order.status, order.deliveryMethod.type),
    statusChanges: order.statusChanges.map((c) => ({ ...c, byName: users.find((u) => u.id === c.byUserId)?.name ?? null })),
  };
}

export const changeStatusSchema = z.object({
  to: z.enum(["new", "confirmed", "preparing", "out_for_delivery", "ready_for_pickup", "completed", "cancelled"]),
  reason: z.string().trim().max(300).optional().transform((v) => v || null),
});

/**
 * Moves an order to its next status. Confirming deducts stock (it may go below zero if the owner
 * confirms despite the warning); cancelling an order whose stock was taken puts it back. Two people
 * acting at once cannot both win: the update only applies if the status is still the one read.
 */
export async function changeOrderStatus(
  actorId: string,
  storeId: string,
  orderId: string,
  input: z.input<typeof changeStatusSchema>,
  ip?: string | null,
): Promise<void> {
  const { to, reason } = changeStatusSchema.parse(input);
  if (to === "cancelled" && (!reason || reason.length < 2)) throw new ManageOrderError("reason_required");
  const db = scopedDb(storeId);
  const from = await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId },
      select: { status: true, deliveryMethod: { select: { type: true } }, items: { select: { productId: true, variantId: true, quantity: true } } },
    });
    if (!order) throw new ManageOrderError("not_found");
    if (!nextStatuses(order.status, order.deliveryMethod.type).includes(to)) throw new ManageOrderError("invalid_transition");
    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: to, ...(to === "cancelled" ? { cancelReason: reason } : {}) },
    });
    if (res.count === 0) throw new ManageOrderError("order_changed");

    const sign = to === "confirmed" ? -1 : to === "cancelled" && STOCK_TAKEN.includes(order.status) ? 1 : 0;
    if (sign !== 0) {
      for (const t of await stockTargets(tx, order.items)) {
        const data = { stockQuantity: { increment: sign * t.qty } };
        if (t.kind === "variant") await tx.productVariant.updateMany({ where: { id: t.id }, data });
        else await tx.product.updateMany({ where: { id: t.id }, data });
      }
    }
    await tx.orderStatusChange.create({ data: { orderId, fromStatus: order.status, toStatus: to, byUserId: actorId, note: to === "cancelled" ? reason : null } });
    return order.status;
  });
  await recordAudit({
    actorId,
    storeId,
    action: "order.status_changed",
    targetType: "order",
    targetId: orderId,
    before: { status: from },
    after: { status: to, ...(reason && to === "cancelled" ? { reason } : {}) },
    ip: ip ?? undefined,
  });
}
