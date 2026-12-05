import "server-only";
import { cookies } from "next/headers";
import type { Session, User } from "@/generated/prisma/client";
import { invalidateSession, sessionCookieName, sessionCookieOptions, validateSessionToken, type AuthSection } from "./session";

/** Sets the section's host-only session cookie (server actions only). */
export async function setSessionCookie(section: AuthSection, token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(sessionCookieName(section), token, sessionCookieOptions(expiresAt));
}

/** The session and user behind the request's cookie for this section, or null. */
export async function getCookieSession(section: AuthSection): Promise<{ session: Session; user: User } | null> {
  const token = (await cookies()).get(sessionCookieName(section))?.value;
  return token ? validateSessionToken(token) : null;
}

/** Deletes the section's current session row and its cookie (server actions only). */
export async function endCookieSession(section: AuthSection): Promise<void> {
  const current = await getCookieSession(section);
  if (current) await invalidateSession(current.session.id);
  (await cookies()).delete(sessionCookieName(section));
}
