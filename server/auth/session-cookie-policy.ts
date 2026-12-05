/**
 * Session cookie policy shared by the auth code and the proxy. Pure: no database, no
 * `server-only`, so proxy.ts can import it.
 */

/** Sections that have their own login. */
export type AuthSection = "admin" | "dashboard";

/**
 * One session cookie per section, always: in preview path mode admin and dashboard share a host,
 * and separate names let both be signed in at once in one browser.
 */
const SESSION_COOKIES: Record<AuthSection, string> = {
  admin: "matjari_session_admin",
  dashboard: "matjari_session_dash",
};

export function sessionCookieName(section: AuthSection): string {
  return SESSION_COOKIES[section];
}

/** The auth section behind a routed section, or null for sections without a login. */
export function authSectionOf(section: string): AuthSection | null {
  return section === "admin" || section === "dashboard" ? section : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;

/** Shape of a session token: 32 random bytes as lowercase RFC 4648 base32, no padding. */
export const SESSION_TOKEN_PATTERN = /^[a-z2-7]{52}$/;

export type SessionCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  expires: Date;
};

/** Host-only cookie options (no `domain`), so a session never leaks to another section's host. */
export function buildSessionCookieOptions(expiresAt: Date, secure: boolean): SessionCookieOptions {
  return { httpOnly: true, sameSite: "lax", secure, path: "/", expires: expiresAt };
}

/**
 * Sliding browser expiry: on a GET carrying a well-formed session cookie, re-set the same value
 * with a fresh 30-day expiry. The database row stays the source of truth (it is validated and
 * extended separately), so refreshing a cookie whose session is gone grants nothing.
 */
export function sessionCookieRefresh(input: {
  method: string;
  section: AuthSection;
  token: string | undefined;
  now: number;
  secure: boolean;
}): { name: string; value: string; options: SessionCookieOptions } | null {
  if (input.method !== "GET") return null;
  if (!input.token || !SESSION_TOKEN_PATTERN.test(input.token)) return null;
  return {
    name: sessionCookieName(input.section),
    value: input.token,
    options: buildSessionCookieOptions(new Date(input.now + SESSION_TTL_MS), input.secure),
  };
}
