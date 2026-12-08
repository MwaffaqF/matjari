import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { assertPlatformAdmin } from "./guard";

export type AccountErrorCode = "not_found" | "cannot_change_self" | "cannot_change_admin";

export class AccountError extends Error {
  constructor(public readonly code: AccountErrorCode) {
    super(code);
    this.name = "AccountError";
  }
}

/** Accounts for the admin list, with their stores and last login. Never returns password hashes. */
export async function listAccounts(opts: { q?: string } = {}) {
  const q = opts.q?.trim().slice(0, 100);
  const where: Prisma.UserWhereInput = q
    ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] }
    : {};
  const rows = await unscopedDb.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      platformRole: true,
      lastLoginAt: true,
      deactivatedAt: true,
      createdAt: true,
      memberships: { select: { role: true, store: { select: { id: true, slug: true, nameAr: true, nameEn: true } } } },
    },
  });
  return rows;
}

/**
 * Deactivates an account: it can no longer sign in and every session ends. Admins cannot
 * deactivate themselves or another admin (that is done in the database by the owner of Matjari).
 */
export async function setAccountActive(adminId: string, userId: string, active: boolean, ip?: string | null): Promise<void> {
  await assertPlatformAdmin(adminId);
  if (adminId === userId) throw new AccountError("cannot_change_self");
  const user = await unscopedDb.user.findUnique({ where: { id: userId }, select: { platformRole: true } });
  if (!user) throw new AccountError("not_found");
  if (user.platformRole === "admin") throw new AccountError("cannot_change_admin");
  if (active) {
    await unscopedDb.user.update({ where: { id: userId }, data: { deactivatedAt: null } });
  } else {
    await unscopedDb.$transaction([
      unscopedDb.user.update({ where: { id: userId }, data: { deactivatedAt: new Date() } }),
      unscopedDb.session.deleteMany({ where: { userId } }),
    ]);
  }
  await recordAudit({ actorId: adminId, action: active ? "user.reactivated" : "user.deactivated", targetType: "User", targetId: userId, ip: ip ?? undefined });
}
