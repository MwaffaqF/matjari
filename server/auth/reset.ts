import "server-only";
import { randomInt } from "node:crypto";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { AuthError } from "./errors";
import { hashPassword } from "./password";

// No look-alikes: 0 O 1 l I.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const TEMP_PASSWORD_LENGTH = 10;

/** 10 characters from an alphabet without look-alikes, for passwords shared by people. */
export function generateTempPassword(): string {
  let out = "";
  for (let i = 0; i < TEMP_PASSWORD_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/**
 * Support/admin resets a user's password to a temporary one, forces a change at next login and
 * signs the user out everywhere. Returns the temporary password for support to share.
 */
export async function resetPasswordBySupport(actorId: string, userId: string): Promise<string> {
  const actor = await unscopedDb.user.findUnique({ where: { id: actorId } });
  if (!actor || actor.deactivatedAt || (actor.platformRole !== "support" && actor.platformRole !== "admin")) {
    throw new AuthError("forbidden");
  }
  const target = await unscopedDb.user.findUnique({ where: { id: userId } });
  if (!target) throw new Error("user not found");
  // Support only resets merchant accounts; admins also reset support accounts. No one resets an
  // admin here (that would hand over the admin account), nor their own password.
  if (target.id === actor.id || target.platformRole === "admin" || (target.platformRole === "support" && actor.platformRole !== "admin")) {
    throw new AuthError("forbidden");
  }

  const temp = generateTempPassword();
  const passwordHash = await hashPassword(temp);
  await unscopedDb.$transaction([
    unscopedDb.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: true } }),
    unscopedDb.session.deleteMany({ where: { userId } }),
  ]);
  await recordAudit({ actorId, action: "user.password_reset", targetType: "User", targetId: userId });
  return temp;
}
