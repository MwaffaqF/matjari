import "server-only";
import { cookies } from "next/headers";
import type { Session, User } from "@/generated/prisma/client";
import { SESSION_COOKIE, invalidateSession, sessionCookieOptions, validateSessionToken } from "./session";

/** Sets the host-only session cookie (server actions only). */
export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
}

/** The session and user behind the request's cookie, or null. */
export async function getCookieSession(): Promise<{ session: Session; user: User } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? validateSessionToken(token) : null;
}

/** Deletes the current session row and the cookie (server actions only). */
export async function endCookieSession(): Promise<void> {
  const current = await getCookieSession();
  if (current) await invalidateSession(current.session.id);
  (await cookies()).delete(SESSION_COOKIE);
}
