import "server-only";
import type { Store } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";

export type StorefrontLookup =
  | { state: "active"; store: Store }
  | { state: "coming_soon" }
  | { state: "unavailable" }
  | { state: "not_found" };

/** Resolves a storefront slug to what the public site should show. */
export async function getStorefrontStore(slug: string): Promise<StorefrontLookup> {
  const store = await unscopedDb.store.findUnique({ where: { slug: slug.trim().toLowerCase() } });
  if (!store) return { state: "not_found" };
  switch (store.status) {
    case "active":
      return { state: "active", store };
    case "suspended":
      return { state: "unavailable" };
    default:
      return { state: "coming_soon" };
  }
}
