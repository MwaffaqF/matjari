import "server-only";
import { z } from "zod";
import { recordAudit } from "@/server/audit/audit";
import { identifierWhere, parseIdentifier } from "@/server/auth/identifier";
import { hashPassword } from "@/server/auth/password";
import { generateTempPassword } from "@/server/auth/reset";
import { invalidateUserSessions } from "@/server/auth/session";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { getStaffLimit } from "@/server/features/features";

export type StaffErrorCode = "limit_reached" | "already_member" | "invalid_identifier" | "cannot_remove_owner" | "not_found";

export class StaffError extends Error {
  constructor(public readonly code: StaffErrorCode) {
    super(code);
    this.name = "StaffError";
  }
}

export type StaffMember = {
  userId: string;
  role: "owner" | "staff";
  name: string;
  email: string | null;
  phone: string | null;
  mustChangePassword: boolean;
  addedAt: Date;
};

/** Members of the store (owner first), with the user details an owner may see. */
export async function listStaff(storeId: string): Promise<{ members: StaffMember[]; limit: number }> {
  const db = scopedDb(storeId);
  const [memberships, limit] = await Promise.all([
    db.storeMember.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    getStaffLimit(storeId),
  ]);
  const users = await unscopedDb.user.findMany({
    where: { id: { in: memberships.map((m) => m.userId) } },
    select: { id: true, name: true, email: true, phone: true, mustChangePassword: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const members = memberships
    .map((m) => {
      const u = byId.get(m.userId);
      return u
        ? { userId: u.id, role: m.role, name: u.name, email: u.email, phone: u.phone, mustChangePassword: u.mustChangePassword, addedAt: m.createdAt }
        : null;
    })
    .filter((m): m is StaffMember => m !== null)
    .sort((a, b) => (a.role === b.role ? 0 : a.role === "owner" ? -1 : 1));
  return { members, limit };
}

const addStaffSchema = z.object({
  name: z.string().trim().min(1).max(80),
  identifier: z.string().trim().min(1).max(256),
  countryIso: z.string().trim().length(2),
});

/**
 * Adds a staff member to the caller's store (owner only, checked by the caller). A new account gets
 * a temporary password that must be changed at first login; an existing account is added as is
 * (tempPassword is null: they sign in with their own password).
 */
export async function addStaff(
  actorId: string,
  storeId: string,
  input: z.input<typeof addStaffSchema>,
  ip?: string | null,
): Promise<{ userId: string; tempPassword: string | null }> {
  const data = addStaffSchema.parse(input);
  const id = parseIdentifier(data.identifier, data.countryIso);
  if (!id) throw new StaffError("invalid_identifier");

  const db = scopedDb(storeId);
  const [count, limit] = await Promise.all([db.storeMember.count(), getStaffLimit(storeId)]);
  if (count >= limit) throw new StaffError("limit_reached");

  const existing = await unscopedDb.user.findUnique({ where: identifierWhere(id) });
  let userId: string;
  let tempPassword: string | null = null;
  if (existing) {
    if (existing.deactivatedAt || existing.platformRole !== "none") throw new StaffError("invalid_identifier");
    if ((await db.storeMember.count({ where: { userId: existing.id } })) > 0) throw new StaffError("already_member");
    userId = existing.id;
  } else {
    tempPassword = generateTempPassword();
    const user = await unscopedDb.user.create({
      data: {
        name: data.name,
        email: id.kind === "email" ? id.email : null,
        phone: id.kind === "phone" ? id.phone : null,
        passwordHash: await hashPassword(tempPassword),
        mustChangePassword: true,
      },
    });
    userId = user.id;
  }
  await db.storeMember.create({ data: { userId, role: "staff" } });
  await recordAudit({
    actorId,
    storeId,
    action: "store.staff_added",
    targetType: "user",
    targetId: userId,
    after: { name: data.name, newAccount: tempPassword !== null },
    ip: ip ?? undefined,
  });
  return { userId, tempPassword };
}

/** Removes a staff member from the caller's store and signs them out. The owner cannot be removed. */
export async function removeStaff(actorId: string, storeId: string, userId: string, ip?: string | null): Promise<void> {
  const db = scopedDb(storeId);
  const member = await db.storeMember.findFirst({ where: { userId } });
  if (!member) throw new StaffError("not_found");
  if (member.role === "owner") throw new StaffError("cannot_remove_owner");
  await db.storeMember.deleteMany({ where: { userId, role: "staff" } });
  await invalidateUserSessions(userId);
  await recordAudit({ actorId, storeId, action: "store.staff_removed", targetType: "user", targetId: userId, ip: ip ?? undefined });
}
