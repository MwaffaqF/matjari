import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Session, User } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { SESSION_TOKEN_PATTERN, SESSION_TTL_MS, buildSessionCookieOptions } from "./session-cookie-policy";

export { sessionCookieName, type AuthSection } from "./session-cookie-policy";

const DAY_MS = 24 * 60 * 60 * 1000;
const RENEW_BELOW_MS = 15 * DAY_MS;

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** RFC 4648 base32, lowercase, no padding. */
function encodeBase32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(buffer << (5 - bits)) & 31];
  return out;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a 30-day session. Only the token's sha256 is stored; the token goes in the cookie. */
export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = encodeBase32(randomBytes(32));
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await unscopedDb.session.create({ data: { id: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

/**
 * Returns the session and user for a token, or null if the token is malformed, unknown,
 * expired, or its user is deactivated. Sessions with less than 15 days left are extended to 30
 * (updateMany, so a session deleted concurrently, e.g. by a logout, yields null instead of P2025).
 * The lookup is by the token's hash, so no secret is compared in user-controlled time.
 */
export async function validateSessionToken(token: string): Promise<{ session: Session; user: User } | null> {
  if (typeof token !== "string" || !SESSION_TOKEN_PATTERN.test(token)) return null;
  const found = await unscopedDb.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
  if (!found) return null;
  const { user, ...session } = found;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await unscopedDb.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  if (user.deactivatedAt) return null;
  if (session.expiresAt.getTime() - now < RENEW_BELOW_MS) {
    const expiresAt = new Date(now + SESSION_TTL_MS);
    const { count } = await unscopedDb.session.updateMany({ where: { id: session.id }, data: { expiresAt } });
    if (count === 0) return null;
    return { session: { ...session, expiresAt }, user };
  }
  return { session, user };
}

export async function invalidateSession(sessionId: string): Promise<void> {
  await unscopedDb.session.deleteMany({ where: { id: sessionId } });
}

export async function invalidateUserSessions(userId: string): Promise<void> {
  await unscopedDb.session.deleteMany({ where: { userId } });
}

/** Host-only cookie options (no `domain`), so a session never leaks to another section's host. */
export function sessionCookieOptions(expiresAt: Date) {
  return buildSessionCookieOptions(expiresAt, env.NODE_ENV === "production");
}
