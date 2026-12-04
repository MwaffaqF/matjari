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

/** Throws AuthError("rate_limited") after 5 signups per hour from the same IP hash. */
export function assertSignupRateLimit(ipHash: string): void {
  if (!checkRateLimit(`signup:${ipHash}`, SIGNUP_RATE_LIMIT.limit, SIGNUP_RATE_LIMIT.windowSec)) {
    throw new AuthError("rate_limited");
  }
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
