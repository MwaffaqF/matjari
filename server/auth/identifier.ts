import "server-only";
import { z } from "zod";
import { normalizePhone } from "@/server/lib/phone";

export type Identifier = { kind: "email"; email: string } | { kind: "phone"; phone: string };

const emailSchema = z.email();

/** Parses a login/signup identifier: a lowercased email, or a phone normalized to E.164. */
export function parseIdentifier(input: string, countryIso: string): Identifier | null {
  const trimmed = input.trim();
  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    return emailSchema.safeParse(email).success ? { kind: "email", email } : null;
  }
  const phone = normalizePhone(trimmed, countryIso);
  return phone ? { kind: "phone", phone } : null;
}

/** Prisma `where` for the user with this identifier. */
export function identifierWhere(id: Identifier): { email: string } | { phone: string } {
  return id.kind === "email" ? { email: id.email } : { phone: id.phone };
}

/** Stable string for an identifier (used for rate-limit keys). */
export function identifierKey(id: Identifier): string {
  return id.kind === "email" ? id.email : id.phone;
}
