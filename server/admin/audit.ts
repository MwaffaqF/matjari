import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { parseLocalDateTime } from "@/server/lib/datetime";

export const AUDIT_PAGE_SIZE = 50;

export type AuditFilter = { store?: string; user?: string; action?: string; from?: string; to?: string; cursor?: string };

/**
 * Audit log for the admin, newest first, filtered by store (link or id), user (email, phone or
 * id), action (exact, or a prefix ending in "."), and dates (datetime-local, store time).
 */
export async function listAuditLog(filter: AuditFilter) {
  const where: Prisma.AuditLogWhereInput = {};
  const store = filter.store?.trim().toLowerCase().slice(0, 100);
  if (store) {
    const s = await unscopedDb.store.findFirst({ where: { OR: [{ slug: store }, { id: filter.store!.trim() }] }, select: { id: true } });
    where.storeId = s?.id ?? "__none__";
  }
  const user = filter.user?.trim().slice(0, 256);
  if (user) {
    const u = await unscopedDb.user.findFirst({ where: { OR: [{ email: user.toLowerCase() }, { phone: user }, { id: user }] }, select: { id: true } });
    where.actorId = u?.id ?? "__none__";
  }
  const action = filter.action?.trim().slice(0, 80);
  if (action) where.action = action.endsWith(".") ? { startsWith: action } : action;
  const from = filter.from ? parseLocalDateTime(filter.from) : null;
  const to = filter.to ? parseLocalDateTime(filter.to) : null;
  if (from || to) where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };

  const rows = await unscopedDb.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_PAGE_SIZE + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor.slice(0, 40) }, skip: 1 } : {}),
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      before: true,
      after: true,
      createdAt: true,
      actor: { select: { id: true, name: true, email: true, phone: true } },
      store: { select: { id: true, slug: true, nameAr: true, nameEn: true } },
    },
  });
  const more = rows.length > AUDIT_PAGE_SIZE;
  const page = more ? rows.slice(0, AUDIT_PAGE_SIZE) : rows;
  return { rows: page, nextCursor: more ? page[page.length - 1].id : null };
}

/** Action names seen so far, for the filter list (with their "group." prefixes). */
export async function listAuditActions(): Promise<string[]> {
  const rows = await unscopedDb.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" }, take: 300 });
  const actions = rows.map((r) => r.action);
  const groups = [...new Set(actions.map((a) => `${a.split(".")[0]}.`))];
  return [...groups, ...actions].sort();
}

export const STORE_VIEW_PAGES = ["orders", "order", "products", "offers", "settings"] as const;
export type StoreViewPage = (typeof STORE_VIEW_PAGES)[number];

/** Logs that admin or support opened a store's data (the "view as owner" screens). */
export async function logStoreView(actorId: string, storeId: string, page: StoreViewPage, targetId?: string, ip?: string | null) {
  await recordAudit({ actorId, storeId, action: "support.store_viewed", targetType: "store", targetId: storeId, after: { page, ...(targetId ? { targetId } : {}) }, ip: ip ?? undefined });
}

/** The store for a "view as owner" screen (with its currency), logging the view. Null if unknown. */
export async function openStoreView(actorId: string, storeId: string, page: StoreViewPage, targetId?: string, ip?: string | null) {
  const store = await unscopedDb.store.findUnique({ where: { id: storeId }, include: { currency: true } });
  if (!store) return null;
  await logStoreView(actorId, store.id, page, targetId, ip);
  return store;
}
