import "server-only";
import type { Store } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";

/** The store this user owns (their most recent one), or null if they have not requested one. */
export async function getOwnedStore(userId: string): Promise<Store | null> {
  const member = await unscopedDb.storeMember.findFirst({
    where: { userId, role: "owner" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { store: true },
  });
  return member?.store ?? null;
}
