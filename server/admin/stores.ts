import "server-only";
import { z } from "zod";
import type { Prisma, StoreStatus } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { FEATURE_KEYS, getEffectiveFeatures, type FeatureKey } from "@/server/features/features";
import { parseLocalDateTime } from "@/server/lib/datetime";
import { assertPlatformAdmin } from "./guard";

export type AdminStoreErrorCode = "not_found" | "invalid_transition" | "reason_required" | "plan_invalid" | "feature_invalid" | "date_invalid";

export class AdminStoreError extends Error {
  constructor(public readonly code: AdminStoreErrorCode) {
    super(code);
    this.name = "AdminStoreError";
  }
}

const DAY = 24 * 3600 * 1000;

/** Platform numbers for the admin overview. */
export async function getPlatformOverview(now = new Date()) {
  const startOfDay = new Date(now);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const monthAgo = new Date(now.getTime() - 30 * DAY);
  const [byStatus, newThisWeek, ordersToday, ordersWeek, quiet] = await Promise.all([
    unscopedDb.store.groupBy({ by: ["status"], _count: { _all: true } }),
    unscopedDb.store.count({ where: { createdAt: { gte: weekAgo } } }),
    unscopedDb.order.count({ where: { createdAt: { gte: startOfDay } } }),
    unscopedDb.order.count({ where: { createdAt: { gte: weekAgo } } }),
    // Active for over 30 days with no order in the last 30 days.
    unscopedDb.store.findMany({
      where: { status: "active", approvedAt: { lt: monthAgo }, orders: { none: { createdAt: { gte: monthAgo } } } },
      orderBy: { approvedAt: "asc" },
      take: 20,
      select: { id: true, slug: true, nameAr: true, nameEn: true, approvedAt: true },
    }),
  ]);
  const counts = Object.fromEntries((["pending", "active", "rejected", "suspended"] as StoreStatus[]).map((s) => [s, 0])) as Record<StoreStatus, number>;
  for (const row of byStatus) counts[row.status] = row._count._all;
  return { counts, newThisWeek, ordersToday, ordersWeek, quiet };
}

export const STORE_STATUSES = ["pending", "active", "rejected", "suspended"] as const;

/** Stores for the admin list: search by name, link or owner contact; filter by status. */
export async function listStores(opts: { q?: string; status?: StoreStatus } = {}) {
  const q = opts.q?.trim().slice(0, 100);
  const where: Prisma.StoreWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(q
      ? {
          OR: [
            { nameAr: { contains: q, mode: "insensitive" } },
            { nameEn: { contains: q, mode: "insensitive" } },
            { slug: { contains: q.toLowerCase() } },
            { members: { some: { role: "owner", user: { OR: [{ email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { name: { contains: q, mode: "insensitive" } }] } } } },
          ],
        }
      : {}),
  };
  const rows = await unscopedDb.store.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      status: true,
      createdAt: true,
      plan: { select: { nameAr: true, nameEn: true } },
      members: { where: { role: "owner" }, take: 1, select: { user: { select: { name: true, email: true, phone: true } } } },
      _count: { select: { products: true, orders: true } },
    },
  });
  return rows.map(({ members, _count, ...s }) => ({ ...s, owner: members[0]?.user ?? null, productCount: _count.products, orderCount: _count.orders }));
}

/** Everything the store detail page shows. */
export async function getAdminStore(storeId: string) {
  const store = await unscopedDb.store.findUnique({
    where: { id: storeId },
    include: {
      plan: true,
      country: { select: { nameAr: true, nameEn: true } },
      currency: { select: { code: true } },
      members: { orderBy: { createdAt: "asc" }, select: { role: true, createdAt: true, user: { select: { id: true, name: true, email: true, phone: true, lastLoginAt: true, deactivatedAt: true } } } },
      _count: { select: { products: true, orders: true, offers: true } },
    },
  });
  if (!store) return null;
  const [addOns, effective, activity, ordersWeek] = await Promise.all([
    scopedDb(storeId).storeFeature.findMany({ orderBy: { featureKey: "asc" } }),
    getEffectiveFeatures(storeId),
    unscopedDb.auditLog.findMany({
      where: { storeId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 15,
      select: { id: true, action: true, createdAt: true, actor: { select: { name: true } } },
    }),
    unscopedDb.order.count({ where: { storeId, createdAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
  ]);
  return { ...store, addOns, effective: [...effective], activity, ordersWeek };
}

async function setStatus(adminId: string, storeId: string, from: StoreStatus, to: StoreStatus, data: Prisma.StoreUpdateManyMutationInput, ip?: string | null) {
  await assertPlatformAdmin(adminId);
  const { count } = await unscopedDb.store.updateMany({ where: { id: storeId, status: from }, data: { status: to, ...data } });
  if (count === 0) {
    if (!(await unscopedDb.store.findUnique({ where: { id: storeId }, select: { id: true } }))) throw new AdminStoreError("not_found");
    throw new AdminStoreError("invalid_transition");
  }
  await recordAudit({ actorId: adminId, storeId, action: `store.${to === "suspended" ? "suspended" : "reactivated"}`, targetType: "store", targetId: storeId, before: { status: from }, after: { status: to, ...data }, ip: ip ?? undefined });
}

/** Suspends an active store: the storefront shows "temporarily unavailable" and the dashboard is closed. */
export async function suspendStore(adminId: string, storeId: string, reason: string, ip?: string | null) {
  const r = reason.trim();
  if (r.length < 2 || r.length > 500) throw new AdminStoreError("reason_required");
  await setStatus(adminId, storeId, "active", "suspended", { suspendedReason: r }, ip);
}

export async function reactivateStore(adminId: string, storeId: string, ip?: string | null) {
  await setStatus(adminId, storeId, "suspended", "active", { suspendedReason: null }, ip);
}

export async function changeStorePlan(adminId: string, storeId: string, planId: string, ip?: string | null) {
  await assertPlatformAdmin(adminId);
  const [store, plan] = await Promise.all([
    unscopedDb.store.findUnique({ where: { id: storeId }, select: { planId: true } }),
    unscopedDb.plan.findUnique({ where: { id: planId }, select: { id: true, key: true } }),
  ]);
  if (!store) throw new AdminStoreError("not_found");
  if (!plan) throw new AdminStoreError("plan_invalid");
  await unscopedDb.store.update({ where: { id: storeId }, data: { planId } });
  await recordAudit({ actorId: adminId, storeId, action: "store.plan_changed", targetType: "store", targetId: storeId, before: { planId: store.planId }, after: { planId, plan: plan.key }, ip: ip ?? undefined });
}

export const addOnInputSchema = z.object({
  featureKey: z.enum(FEATURE_KEYS),
  enabled: z.boolean(),
  /** datetime-local in store time, or empty for no expiry. */
  expiresAt: z.string().trim().max(20).optional().default(""),
});

/** Turns an add-on on (optionally until a date) or off for one store. */
export async function setStoreAddOn(adminId: string, storeId: string, input: z.input<typeof addOnInputSchema>, ip?: string | null) {
  await assertPlatformAdmin(adminId);
  const parsed = addOnInputSchema.safeParse(input);
  if (!parsed.success) throw new AdminStoreError("feature_invalid");
  const { featureKey, enabled } = parsed.data;
  const expiresAt = parsed.data.expiresAt ? parseLocalDateTime(parsed.data.expiresAt) : null;
  if (parsed.data.expiresAt && (!expiresAt || expiresAt <= new Date())) throw new AdminStoreError("date_invalid");
  if (!(await unscopedDb.store.findUnique({ where: { id: storeId }, select: { id: true } }))) throw new AdminStoreError("not_found");
  const db = scopedDb(storeId);
  const existing = await db.storeFeature.findFirst({ where: { featureKey } });
  if (existing) {
    await db.storeFeature.updateMany({ where: { id: existing.id }, data: { enabled, expiresAt: enabled ? expiresAt : existing.expiresAt, enabledById: adminId, enabledAt: new Date() } });
  } else if (enabled) {
    await db.storeFeature.create({ data: { featureKey, enabled, expiresAt, enabledById: adminId } });
  }
  await recordAudit({ actorId: adminId, storeId, action: enabled ? "store.addon_enabled" : "store.addon_disabled", targetType: "store_feature", targetId: featureKey, after: { featureKey, enabled, expiresAt }, ip: ip ?? undefined });
}

export async function listPlans() {
  return unscopedDb.plan.findMany({ orderBy: [{ isDefault: "desc" }, { nameEn: "asc" }], select: { id: true, key: true, nameAr: true, nameEn: true, features: true, staffLimit: true, isDefault: true } });
}

export async function listAddOns() {
  return unscopedDb.addOn.findMany({ orderBy: { featureKey: "asc" }, select: { featureKey: true, nameAr: true, nameEn: true } });
}

export type { FeatureKey };
