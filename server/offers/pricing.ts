import "server-only";
import type { OfferTargetType, OfferType } from "@/generated/prisma/client";
import { scopedDb } from "@/server/db/client";
import { hasFeature } from "@/server/features/features";
import { applyOffer } from "@/lib/offer-math";

export type ResolvedOffer = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  type: OfferType;
  percentOff: number | null;
  amountOffMinor: number | null;
  target: OfferTargetType;
  startsAt: Date;
  endsAt: Date | null;
  createdAt: Date;
  occasionAr: string | null;
  occasionEn: string | null;
  bannerUrl: string | null;
  showBanner: boolean;
  /** Categories covered, children of chosen parents included. */
  categoryIds: Set<string>;
  productIds: Set<string>;
  excludedIds: Set<string>;
};

type OfferRow = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  type: OfferType;
  percentOff: number | null;
  amountOffMinor: number | null;
  target: OfferTargetType;
  startsAt: Date;
  endsAt: Date | null;
  createdAt: Date;
  occasionAr: string | null;
  occasionEn: string | null;
  bannerUrl: string | null;
  showBanner: boolean;
  targets: { categoryId: string | null; productId: string | null; excluded: boolean }[];
};

/** Turns offer rows into lookup sets; a chosen parent category also covers its children. */
export function resolveOffers(rows: OfferRow[], categories: { id: string; parentId: string | null }[]): ResolvedOffer[] {
  return rows.map(({ targets, ...o }) => {
    const chosen = new Set(targets.flatMap((t) => (t.categoryId ? [t.categoryId] : [])));
    const categoryIds = new Set([...chosen, ...categories.filter((c) => c.parentId && chosen.has(c.parentId)).map((c) => c.id)]);
    return {
      ...o,
      categoryIds,
      productIds: new Set(targets.flatMap((t) => (t.productId && !t.excluded ? [t.productId] : []))),
      excludedIds: new Set(targets.flatMap((t) => (t.productId && t.excluded ? [t.productId] : []))),
    };
  });
}

export function offerCovers(offer: ResolvedOffer, productId: string, productCategoryIds: string[]): boolean {
  if (offer.excludedIds.has(productId)) return false;
  if (offer.target === "all_products") return true;
  if (offer.target === "products") return offer.productIds.has(productId);
  return productCategoryIds.some((c) => offer.categoryIds.has(c));
}

const SPECIFICITY: Record<OfferTargetType, number> = { products: 3, categories: 2, all_products: 1 };

/**
 * The one offer for a product. Saving keeps offers from overlapping; if a product still falls in
 * two (e.g. added to a category later), the most specific, then the newest, wins.
 */
export function offerForProduct(offers: ResolvedOffer[], productId: string, productCategoryIds: string[]): ResolvedOffer | null {
  let best: ResolvedOffer | null = null;
  for (const o of offers) {
    if (!offerCovers(o, productId, productCategoryIds)) continue;
    if (!best || SPECIFICITY[o.target] > SPECIFICITY[best.target] || (SPECIFICITY[o.target] === SPECIFICITY[best.target] && o.createdAt > best.createdAt)) best = o;
  }
  return best;
}

export const OFFER_SELECT = {
  id: true,
  nameAr: true,
  nameEn: true,
  type: true,
  percentOff: true,
  amountOffMinor: true,
  target: true,
  startsAt: true,
  endsAt: true,
  createdAt: true,
  occasionAr: true,
  occasionEn: true,
  bannerUrl: true,
  showBanner: true,
  targets: { select: { categoryId: true, productId: true, excluded: true } },
} as const;

/** Offers running at `at` (active, started, not ended), or none when the store's plan has no offers. */
export async function getRunningOffers(storeId: string, at = new Date()): Promise<ResolvedOffer[]> {
  if (!(await hasFeature(storeId, "offers"))) return [];
  const db = scopedDb(storeId);
  const [rows, categories] = await Promise.all([
    db.offer.findMany({
      where: { active: true, startsAt: { lte: at }, OR: [{ endsAt: null }, { endsAt: { gt: at } }] },
      select: OFFER_SELECT,
    }),
    db.category.findMany({ select: { id: true, parentId: true } }),
  ]);
  return resolveOffers(rows, categories);
}

/** Category ids of each product, for offer lookups. */
export async function productCategoryMap(storeId: string, productIds: string[]): Promise<Map<string, string[]>> {
  const rows = await scopedDb(storeId).productCategory.findMany({ where: { productId: { in: productIds } }, select: { productId: true, categoryId: true } });
  const map = new Map<string, string[]>();
  for (const r of rows) map.set(r.productId, [...(map.get(r.productId) ?? []), r.categoryId]);
  return map;
}

export type PublicOffer = { id: string; type: OfferType; percentOff: number | null; amountOffMinor: number | null; nameAr: string; nameEn: string | null };

export function publicOffer(o: ResolvedOffer | null): PublicOffer | null {
  return o ? { id: o.id, type: o.type, percentOff: o.percentOff, amountOffMinor: o.amountOffMinor, nameAr: o.nameAr, nameEn: o.nameEn } : null;
}

export { applyOffer };

/** Running offers that show a banner on the storefront home, newest first. */
export async function listOfferBanners(storeId: string) {
  const offers = await getRunningOffers(storeId);
  return offers
    .filter((o) => o.showBanner)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((o) => ({ ...publicOffer(o)!, occasionAr: o.occasionAr, occasionEn: o.occasionEn, bannerUrl: o.bannerUrl, endsAt: o.endsAt }));
}
