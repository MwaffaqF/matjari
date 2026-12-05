import "server-only";
import { unscopedDb } from "@/server/db/client";
import { validateSlug } from "@/server/lib/slug";

export type SlugAvailability =
  | { status: "available"; slug: string }
  | { status: "taken"; slug: string }
  | { status: "invalid"; reason: "length" | "format" | "reserved" };

/**
 * Live availability of a store link. `ownStoreId` is the caller's own store (a rejected request
 * being edited), whose current slug counts as available to them.
 */
export async function checkSlugAvailability(input: string, ownStoreId?: string): Promise<SlugAvailability> {
  const result = validateSlug(input);
  if (!result.ok) return { status: "invalid", reason: result.reason };
  const existing = await unscopedDb.store.findUnique({ where: { slug: result.slug }, select: { id: true } });
  if (existing && existing.id !== ownStoreId) return { status: "taken", slug: result.slug };
  return { status: "available", slug: result.slug };
}
