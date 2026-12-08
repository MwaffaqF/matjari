import "server-only";
import type { Store } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { deriveBrandPalette, DEFAULT_STORE_BRAND, type BrandPalette } from "@/server/lib/color";
import type { SocialLinks, StoreService } from "@/server/stores/settings";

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

export type PublicStore = {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  palette: BrandPalette;
  contactPhone: string | null;
  whatsappNumber: string | null;
  email: string | null;
  addressAr: string | null;
  addressEn: string | null;
  mapUrl: string | null;
  socialLinks: SocialLinks;
  services: StoreService[];
  defaultLocale: "ar" | "en";
};

/** Only what a customer may see: never members, plan, request notes or moderation reasons. */
export function toPublicStore(store: Store): PublicStore {
  return {
    id: store.id,
    slug: store.slug,
    nameAr: store.nameAr,
    nameEn: store.nameEn,
    descriptionAr: store.descriptionAr,
    descriptionEn: store.descriptionEn,
    logoUrl: store.logoUrl,
    coverUrl: store.coverUrl,
    palette: deriveBrandPalette(store.primaryColor ?? DEFAULT_STORE_BRAND, store.accentColor),
    contactPhone: store.contactPhone,
    whatsappNumber: store.whatsappNumber,
    email: store.email,
    addressAr: store.addressAr,
    addressEn: store.addressEn,
    mapUrl: store.mapUrl,
    socialLinks: (store.socialLinks ?? {}) as SocialLinks,
    services: (Array.isArray(store.services) ? store.services : []) as StoreService[],
    defaultLocale: store.defaultLocale === "en" ? "en" : "ar",
  };
}

export type PublicStoreLookup =
  | { state: "active"; store: PublicStore }
  | { state: "coming_soon" }
  | { state: "unavailable" }
  | { state: "not_found" };

export async function getPublicStore(slug: string): Promise<PublicStoreLookup> {
  const lookup = await getStorefrontStore(slug);
  return lookup.state === "active" ? { state: "active", store: toPublicStore(lookup.store) } : lookup;
}
