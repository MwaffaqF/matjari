import "server-only";
import { unscopedDb } from "@/server/db/client";
import { AuthError } from "./errors";
import { hashPassword, verifyPassword } from "./password";
import { isStrongEnough } from "./signup";

/**
 * Changes a user's password after checking the current one, clears `mustChangePassword`, and
 * deletes the user's other sessions. Pass `currentSessionId` to keep the session making the
 * change; without it every session of the user is deleted. Throws AuthError("same_password") if
 * the new password equals the current one.
 */
export async function changePassword(
  userId: string,
  current: string,
  next: string,
  currentSessionId?: string,
): Promise<void> {
  const user = await unscopedDb.user.findUnique({ where: { id: userId } });
  if (!user || user.deactivatedAt || !(await verifyPassword(user.passwordHash, current))) {
    throw new AuthError("invalid_credentials");
  }
  if (!isStrongEnough(next)) throw new AuthError("weak_password");
  // Keeping the same password would clear a forced change while keeping a temporary password
  // an admin knows.
  if (next === current || (await verifyPassword(user.passwordHash, next))) {
    throw new AuthError("same_password");
  }

  const passwordHash = await hashPassword(next);
  await unscopedDb.$transaction([
    unscopedDb.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } }),
    unscopedDb.session.deleteMany({
      where: currentSessionId ? { userId, id: { not: currentSessionId } } : { userId },
    }),
  ]);
}
