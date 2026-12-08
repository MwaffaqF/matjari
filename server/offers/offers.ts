import "server-only";
import { z } from "zod";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { hasFeature } from "@/server/features/features";
import { toLatinDigits } from "@/server/lib/digits";
import { parseLocalDateTime } from "@/server/lib/datetime";
import { parseMoneyInput } from "@/server/lib/money";
import { isUploadedStoreImage } from "@/server/stores/images";
import { OFFER_SELECT, offerCovers, resolveOffers, type ResolvedOffer } from "./pricing";

export type OfferErrorCode =
  | "not_found"
  | "feature_off"
  | "value_invalid"
  | "dates_invalid"
  | "targets_invalid"
  | "image_invalid"
  | "overlaps";

export class OfferError extends Error {
  constructor(
    public readonly code: OfferErrorCode,
    public readonly field?: string,
  ) {
    super(code);
    this.name = "OfferError";
  }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const offerInputSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  nameAr: z.string().trim().min(1).max(80),
  nameEn: optionalText(80),
  type: z.enum(["percentage", "fixed_amount"]),
  value: z.string().trim().min(1).max(40),
  target: z.enum(["all_products", "categories", "products"]),
  categoryIds: z.array(z.string().min(1).max(40)).max(200).default([]),
  productIds: z.array(z.string().min(1).max(40)).max(1000).default([]),
  startsAt: z.string().trim().max(20),
  endsAt: z.string().trim().max(20).optional().default(""),
  occasionAr: optionalText(40),
  occasionEn: optionalText(40),
  bannerUrl: optionalText(1000),
  showBanner: z.boolean().default(false),
  active: z.boolean().default(true),
  /** What to do with items already in another offer for overlapping dates. */
  resolve: z.enum(["ask", "move", "keep"]).default("ask"),
});
export type OfferInput = z.input<typeof offerInputSchema>;

export type OfferConflict = { productId: string; nameAr: string; nameEn: string | null; offerId: string; offerNameAr: string; offerNameEn: string | null };
export type SaveOfferResult = { status: "saved"; id: string } | { status: "conflicts"; conflicts: OfferConflict[] };

type Range = { startsAt: Date; endsAt: Date | null };

/** Two offers run at the same time somewhere from now on. */
export function rangesOverlap(a: Range, b: Range, now = new Date()): boolean {
  const aStart = Math.max(a.startsAt.getTime(), now.getTime());
  const bStart = Math.max(b.startsAt.getTime(), now.getTime());
  const aEnd = a.endsAt?.getTime() ?? Infinity;
  const bEnd = b.endsAt?.getTime() ?? Infinity;
  return aStart < aEnd && bStart < bEnd && aStart < bEnd && bStart < aEnd;
}

async function storeCatalog(storeId: string) {
  const db = scopedDb(storeId);
  const [products, categories] = await Promise.all([
    db.product.findMany({ select: { id: true, nameAr: true, nameEn: true, categories: { select: { categoryId: true } } } }),
    db.category.findMany({ select: { id: true, parentId: true } }),
  ]);
  return { products: products.map((p) => ({ ...p, categoryIds: p.categories.map((c) => c.categoryId) })), categories };
}

/** Active, unfinished offers of the store other than `exceptId`. */
async function otherOffers(storeId: string, categories: { id: string; parentId: string | null }[], exceptId?: string, now = new Date()) {
  const rows = await scopedDb(storeId).offer.findMany({
    where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }], ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: OFFER_SELECT,
  });
  return resolveOffers(rows, categories);
}

function conflictsFor(
  offer: ResolvedOffer,
  others: ResolvedOffer[],
  products: { id: string; nameAr: string; nameEn: string | null; categoryIds: string[] }[],
): OfferConflict[] {
  const out: OfferConflict[] = [];
  for (const other of others) {
    if (!rangesOverlap(offer, other)) continue;
    for (const p of products) {
      if (offerCovers(offer, p.id, p.categoryIds) && offerCovers(other, p.id, p.categoryIds)) {
        out.push({ productId: p.id, nameAr: p.nameAr, nameEn: p.nameEn, offerId: other.id, offerNameAr: other.nameAr, offerNameEn: other.nameEn });
      }
    }
  }
  return out;
}

/**
 * Creates or updates an offer. An item can be in only one running or scheduled offer for any
 * moment: when the new offer would share items with another, nothing is saved and the items are
 * returned (`resolve: "ask"`); `move` takes them out of the other offers, `keep` leaves them out
 * of this one.
 */
export async function saveOffer(actorId: string, storeId: string, input: OfferInput, ip?: string | null): Promise<SaveOfferResult> {
  if (!(await hasFeature(storeId, "offers"))) throw new OfferError("feature_off");
  const data = offerInputSchema.parse(input);
  const db = scopedDb(storeId);
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } });

  let percentOff: number | null = null;
  let amountOffMinor: number | null = null;
  if (data.type === "percentage") {
    const n = Number(toLatinDigits(data.value).replace(/[%٪\s]/g, ""));
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new OfferError("value_invalid", "value");
    percentOff = n;
  } else {
    amountOffMinor = parseMoneyInput(data.value, store.currency.decimals);
    if (amountOffMinor === null || amountOffMinor <= 0) throw new OfferError("value_invalid", "value");
  }

  const startsAt = parseLocalDateTime(data.startsAt);
  const endsAt = data.endsAt ? parseLocalDateTime(data.endsAt) : null;
  if (!startsAt || (data.endsAt && !endsAt) || (endsAt && endsAt <= startsAt) || (endsAt && endsAt <= new Date())) {
    throw new OfferError("dates_invalid", data.endsAt ? "endsAt" : "startsAt");
  }

  const { products, categories } = await storeCatalog(storeId);
  const categoryIds = data.target === "categories" ? [...new Set(data.categoryIds)] : [];
  let productIds = data.target === "products" ? [...new Set(data.productIds)] : [];
  if (categoryIds.some((id) => !categories.some((c) => c.id === id)) || productIds.some((id) => !products.some((p) => p.id === id))) {
    throw new OfferError("targets_invalid");
  }
  if ((data.target === "categories" && categoryIds.length === 0) || (data.target === "products" && productIds.length === 0)) {
    throw new OfferError("targets_invalid");
  }
  if (data.bannerUrl && !(await isUploadedStoreImage(storeId, "banner", data.bannerUrl))) throw new OfferError("image_invalid", "bannerUrl");
  if (data.id && !(await db.offer.findFirst({ where: { id: data.id }, select: { id: true } }))) throw new OfferError("not_found");

  const draft: ResolvedOffer = resolveOffers(
    [
      {
        id: data.id ?? "new",
        nameAr: data.nameAr,
        nameEn: data.nameEn,
        type: data.type,
        percentOff,
        amountOffMinor,
        target: data.target,
        startsAt,
        endsAt,
        createdAt: new Date(),
        occasionAr: data.occasionAr,
        occasionEn: data.occasionEn,
        bannerUrl: data.bannerUrl,
        showBanner: data.showBanner,
        targets: [...categoryIds.map((categoryId) => ({ categoryId, productId: null, excluded: false })), ...productIds.map((productId) => ({ categoryId: null, productId, excluded: false }))],
      },
    ],
    categories,
  )[0];
  const conflicts = data.active ? conflictsFor(draft, await otherOffers(storeId, categories, data.id), products) : [];
  if (conflicts.length > 0 && data.resolve === "ask") return { status: "conflicts", conflicts };

  const conflictIds = [...new Set(conflicts.map((c) => c.productId))];
  let exclusions: string[] = [];
  if (data.resolve === "keep" && conflictIds.length > 0) {
    if (data.target === "products") productIds = productIds.filter((id) => !conflictIds.includes(id));
    else exclusions = conflictIds;
  }

  const fields = {
    nameAr: data.nameAr,
    nameEn: data.nameEn,
    type: data.type,
    percentOff,
    amountOffMinor,
    target: data.target,
    startsAt,
    endsAt,
    occasionAr: data.occasionAr,
    occasionEn: data.occasionEn,
    bannerUrl: data.bannerUrl,
    showBanner: data.showBanner,
    active: data.active,
  };
  const id = await db.$transaction(async (tx) => {
    let offerId = data.id;
    if (offerId) {
      await tx.offer.updateMany({ where: { id: offerId }, data: fields });
      await tx.offerTarget.deleteMany({ where: { offerId } });
    } else {
      offerId = (await tx.offer.create({ data: fields })).id;
    }
    const targets = [
      ...categoryIds.map((categoryId) => ({ offerId: offerId!, categoryId })),
      ...productIds.map((productId) => ({ offerId: offerId!, productId })),
      ...exclusions.map((productId) => ({ offerId: offerId!, productId, excluded: true })),
    ];
    if (targets.length > 0) await tx.offerTarget.createMany({ data: targets });

    if (data.resolve === "move") {
      for (const c of conflicts) {
        // A chosen product leaves the other offer; whole-store or category offers get an exclusion.
        const removed = await tx.offerTarget.deleteMany({ where: { offerId: c.offerId, productId: c.productId, excluded: false } });
        if (removed.count === 0) await tx.offerTarget.createMany({ data: [{ offerId: c.offerId, productId: c.productId, excluded: true }] });
      }
    }
    return offerId;
  });

  await recordAudit({
    actorId,
    storeId,
    action: data.id ? "offer.updated" : "offer.created",
    targetType: "offer",
    targetId: id,
    after: { ...fields, categoryIds, productIds, exclusions, moved: data.resolve === "move" ? conflicts : [] },
    ip: ip ?? undefined,
  });
  return { status: "saved", id };
}

export type OfferListStatus = "running" | "scheduled" | "ended" | "paused";

export function offerStatus(o: { active: boolean; startsAt: Date; endsAt: Date | null }, now = new Date()): OfferListStatus {
  if (o.endsAt && o.endsAt <= now) return "ended";
  if (!o.active) return "paused";
  return o.startsAt > now ? "scheduled" : "running";
}

/** Offers for the dashboard list: running, scheduled, paused, then ended. */
export async function listOffers(storeId: string) {
  const db = scopedDb(storeId);
  const rows = await db.offer.findMany({
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    take: 200,
    select: { ...OFFER_SELECT, active: true },
  });
  const order: OfferListStatus[] = ["running", "scheduled", "paused", "ended"];
  return rows
    .map((o) => ({
      ...o,
      status: offerStatus(o),
      itemCount: o.target === "products" ? o.targets.filter((t) => t.productId && !t.excluded).length : null,
      categoryCount: o.target === "categories" ? o.targets.filter((t) => t.categoryId).length : null,
      excludedCount: o.targets.filter((t) => t.excluded).length,
    }))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
}

export async function getOffer(storeId: string, id: string) {
  const o = await scopedDb(storeId).offer.findFirst({ where: { id }, select: { ...OFFER_SELECT, active: true } });
  return o ? { ...o, status: offerStatus(o) } : null;
}

/**
 * Pauses or resumes an offer. Resuming is refused when items are now in another offer for the same
 * dates (the owner edits the offer to choose).
 */
export async function setOfferActive(actorId: string, storeId: string, id: string, active: boolean, ip?: string | null): Promise<void> {
  const db = scopedDb(storeId);
  const row = await db.offer.findFirst({ where: { id }, select: OFFER_SELECT });
  if (!row) throw new OfferError("not_found");
  if (active) {
    const { products, categories } = await storeCatalog(storeId);
    const [offer] = resolveOffers([row], categories);
    if (conflictsFor(offer, await otherOffers(storeId, categories, id), products).length > 0) throw new OfferError("overlaps");
  }
  await db.offer.updateMany({ where: { id }, data: { active } });
  await recordAudit({ actorId, storeId, action: active ? "offer.resumed" : "offer.paused", targetType: "offer", targetId: id, ip: ip ?? undefined });
}

/** Deletes an offer. Orders keep their prices (the order items' link is cleared). */
export async function deleteOffer(actorId: string, storeId: string, id: string, ip?: string | null): Promise<void> {
  const db = scopedDb(storeId);
  const res = await db.offer.deleteMany({ where: { id } });
  if (res.count === 0) throw new OfferError("not_found");
  await recordAudit({ actorId, storeId, action: "offer.deleted", targetType: "offer", targetId: id, ip: ip ?? undefined });
}

/** Products and categories the offer form can target, with what its price preview needs. */
export async function getOfferFormData(storeId: string) {
  const db = scopedDb(storeId);
  const [products, categories, store] = await Promise.all([
    db.product.findMany({
      where: { status: { not: "draft" } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: 1000,
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        priceMinor: true,
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
        categories: { select: { categoryId: true } },
      },
    }),
    db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, nameAr: true, nameEn: true, parentId: true } }),
    unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } }),
  ]);
  return {
    products: products.map(({ images, categories: cs, ...p }) => ({ ...p, coverUrl: images[0]?.url ?? null, categoryIds: cs.map((c) => c.categoryId) })),
    categories,
    currency: store.currency,
  };
}
