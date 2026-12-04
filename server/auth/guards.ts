import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { MemberRole, Store, StoreMember, User } from "@/generated/prisma/client";
import { scopedDb, unscopedDb, type ScopedDb } from "@/server/db/client";
import { SESSION_COOKIE, validateSessionToken } from "./session";

export const MATJARI_STORE_COOKIE = "matjari_store";

export type StoreAccess =
  | { kind: "ok"; store: Store; member: StoreMember }
  | { kind: "no_store" }
  | { kind: "inactive"; store: Store }
  | { kind: "forbidden_role"; store: Store; member: StoreMember };

/**
 * Picks the user's current store: the preferred store if they are a member of it, otherwise
 * their first membership. Pure decision logic; the guards turn the result into redirects.
 */
export async function resolveStoreAccess(
  user: User,
  preferredStoreId?: string,
  roles?: MemberRole[],
): Promise<StoreAccess> {
  const memberships = await unscopedDb.storeMember.findMany({
    where: { userId: user.id },
    include: { store: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (memberships.length === 0) return { kind: "no_store" };
  const chosen = memberships.find((m) => m.storeId === preferredStoreId) ?? memberships[0];
  const { store, ...member } = chosen;
  if (store.status !== "active") return { kind: "inactive", store };
  if (roles && !roles.includes(member.role)) return { kind: "forbidden_role", store, member };
  return { kind: "ok", store, member };
}

export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (await validateSessionToken(token))?.user ?? null;
}

export async function requireUser(opts: { allowMustChange?: boolean } = {}): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword && !opts.allowMustChange) redirect("/change-password");
  return user;
}

/** `admin` satisfies `support`. Anyone else gets a 404 so the section's existence is not revealed. */
export async function requirePlatformRole(min: "support" | "admin"): Promise<User> {
  const user = await requireUser();
  const ok = user.platformRole === "admin" || (min === "support" && user.platformRole === "support");
  if (!ok) notFound();
  return user;
}

export async function requireStoreAccess(
  opts: { roles?: MemberRole[] } = {},
): Promise<{ user: User; store: Store; member: StoreMember; db: ScopedDb }> {
  const user = await requireUser();
  const preferred = (await cookies()).get(MATJARI_STORE_COOKIE)?.value;
  const access = await resolveStoreAccess(user, preferred, opts.roles);
  if (access.kind === "no_store" || access.kind === "inactive") redirect("/request");
  if (access.kind === "forbidden_role") notFound();
  return { user, store: access.store, member: access.member, db: scopedDb(access.store.id) };
}
