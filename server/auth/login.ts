import "server-only";
import type { PlatformRole, User } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { AuthError } from "./errors";
import { identifierKey, identifierWhere, parseIdentifier } from "./identifier";
import { hashPassword, verifyPassword } from "./password";
import { createSession } from "./session";

export const LOGIN_RATE_LIMIT = { limit: 10, windowSec: 15 * 60 } as const;

const ROLES_FOR: Record<"support" | "admin", readonly PlatformRole[]> = {
  support: ["support", "admin"],
  admin: ["admin"],
};

// Verified against when no user matches, so unknown identifiers cost the same Argon2 time.
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("matjari-timing-dummy-password");
  return dummyHash;
}

/**
 * Logs a user in with email or phone + password and creates a session.
 * Every failure (unknown identifier, wrong password, deactivated, missing platform role) throws
 * the same AuthError("invalid_credentials"). Throws AuthError("rate_limited") after 10 attempts
 * per 15 minutes for the same normalized identifier.
 */
export async function login(input: {
  identifier: string;
  password: string;
  countryIso: string;
  requiredRole?: "support" | "admin";
}): Promise<{ user: User; token: string; expiresAt: Date }> {
  const id = parseIdentifier(input.identifier, input.countryIso);
  // Unparseable input is keyed by its (bounded) raw text so it is limited too.
  const key = `login:${id ? identifierKey(id) : input.identifier.trim().toLowerCase().slice(0, 256)}`;
  if (!checkRateLimit(key, LOGIN_RATE_LIMIT.limit, LOGIN_RATE_LIMIT.windowSec)) {
    throw new AuthError("rate_limited");
  }

  const user = id ? await unscopedDb.user.findUnique({ where: identifierWhere(id) }) : null;
  const passwordOk = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);
  if (!user || !passwordOk || user.deactivatedAt) throw new AuthError("invalid_credentials");
  if (input.requiredRole && !ROLES_FOR[input.requiredRole].includes(user.platformRole)) {
    throw new AuthError("invalid_credentials");
  }

  const { token, expiresAt } = await createSession(user.id);
  await unscopedDb.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { user, token, expiresAt };
}
