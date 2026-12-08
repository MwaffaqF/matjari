import "server-only";
import { AuthError } from "@/server/auth/errors";
import { unscopedDb } from "@/server/db/client";

/** Re-checks on the server that the actor is an active platform admin (support is read-only). */
export async function assertPlatformAdmin(userId: string): Promise<void> {
  const user = await unscopedDb.user.findUnique({ where: { id: userId } });
  if (!user || user.platformRole !== "admin" || user.deactivatedAt) throw new AuthError("forbidden");
}
