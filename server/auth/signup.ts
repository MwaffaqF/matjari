import "server-only";
import type { User } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { AuthError } from "./errors";
import { identifierWhere, parseIdentifier } from "./identifier";
import { hashPassword } from "./password";

export const MIN_PASSWORD_LENGTH = 8;
export const SIGNUP_RATE_LIMIT = { limit: 5, windowSec: 60 * 60 } as const;
/**
 * Requests whose client IP cannot be determined share one bucket. It is much larger than the
 * per-IP limit so that a missing header (misconfigured proxy) cannot lock every signup out after
 * five accounts, while still capping abuse through that path.
 */
export const SIGNUP_UNKNOWN_IP_RATE_LIMIT = { limit: 50, windowSec: 60 * 60 } as const;

/**
 * Throws AuthError("rate_limited") after 5 signups per hour from the same IP hash, or after 50 per
 * hour in total from requests with no known IP (`ipHash` null).
 */
export function assertSignupRateLimit(ipHash: string | null): void {
  const ok =
    ipHash === null
      ? checkRateLimit("signup:unknown", SIGNUP_UNKNOWN_IP_RATE_LIMIT.limit, SIGNUP_UNKNOWN_IP_RATE_LIMIT.windowSec)
      : checkRateLimit(`signup:${ipHash}`, SIGNUP_RATE_LIMIT.limit, SIGNUP_RATE_LIMIT.windowSec);
  if (!ok) throw new AuthError("rate_limited");
}

export function isStrongEnough(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH;
}

/** Creates an owner account with exactly one identifier (email or E.164 phone). */
export async function registerOwner(input: {
  name: string;
  identifier: string;
  password: string;
  countryIso: string;
}): Promise<User> {
  const id = parseIdentifier(input.identifier, input.countryIso);
  if (!id) throw new AuthError("invalid_identifier");
  if (!isStrongEnough(input.password)) throw new AuthError("weak_password");

  const where = identifierWhere(id);
  if (await unscopedDb.user.findUnique({ where })) throw new AuthError("identifier_taken");

  const passwordHash = await hashPassword(input.password);
  try {
    return await unscopedDb.user.create({
      data: {
        name: input.name.trim(),
        email: id.kind === "email" ? id.email : null,
        phone: id.kind === "phone" ? id.phone : null,
        passwordHash,
      },
    });
  } catch (error) {
    // A concurrent signup with the same identifier won the race.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AuthError("identifier_taken");
    }
    throw error;
  }
}
