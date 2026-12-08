import "server-only";
import { z } from "zod";
import { scopedDb } from "@/server/db/client";
import { listAttributesByType } from "@/server/catalog/attributes";
import { applyOffer, getRunningOffers, offerForProduct, productCategoryMap } from "@/server/offers/pricing";
import type { LabelPair } from "./catalog";

export const MAX_CART_LINES = 30;
export const MAX_LINE_QTY = 20;

export const cartItemsSchema = z
  .array(z.object({ productId: z.string().min(1).max(40), variantId: z.string().min(1).max(40).nullable().optional(), qty: z.number().int().min(1).max(MAX_LINE_QTY) }))
  .max(MAX_CART_LINES);
export type CartItemInput = z.input<typeof cartItemsSchema>[number];

export type CartLine = {
  productId: string;
  variantId: string | null;
  name: LabelPair;
  optionLabel: LabelPair[];
  imageUrl: string | null;
  /** Price before any offer. */
  unitPriceMinor: number;
  /** Price after the item's offer (same as unitPriceMinor without one). */
  discountedUnitMinor: number;
  offer: { id: string; nameAr: string; nameEn: string | null } | null;
  qty: number;
  lineTotalMinor: number;
  /** null = unlimited; otherwise how many can be ordered now. */
  available: number | null;
  status: "ok" | "unavailable" | "insufficient";
  attributes: Record<string, string>;
};

export type PricedCart = {
  lines: CartLine[];
  /** Before offers. */
  subtotalMinor: number;
  discountMinor: number;
  /** subtotal - discount (delivery not included). */
  itemsTotalMinor: number;
};

/**
 * Prices the cart from current data, with each item's running offer. Unknown, hidden or inactive
 * items come back as unavailable.
 */
export async function priceCart(storeId: string, rawItems: CartItemInput[]): Promise<PricedCart> {
  // The same item listed twice is merged, so the stock check sees the full quantity.
  const merged = new Map<string, { productId: string; variantId: string | null; qty: number }>();
  for (const i of cartItemsSchema.parse(rawItems)) {
    const key = `${i.productId}:${i.variantId ?? ""}`;
    const prev = merged.get(key);
    merged.set(key, { productId: i.productId, variantId: i.variantId ?? null, qty: Math.min(MAX_LINE_QTY, (prev?.qty ?? 0) + i.qty) });
  }
  const items = [...merged.values()];
  const db = scopedDb(storeId);
  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    include: { images: { orderBy: [{ sortOrder: "asc" }], take: 1, select: { url: true } }, variants: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const [attrs, offers, productCats] = await Promise.all([listAttributesByType(storeId), getRunningOffers(storeId), productCategoryMap(storeId, productIds)]);
  const lines: CartLine[] = [];
  for (const item of items) {
    const p = byId.get(item.productId);
    const name: LabelPair = p ? { ar: p.nameAr, en: p.nameEn } : { ar: "—", en: null };
    // Photos only for products the customer may see.
    const base = { productId: item.productId, variantId: item.variantId, name, imageUrl: p?.status === "active" ? (p.images[0]?.url ?? null) : null, qty: item.qty };
    if (!p || p.status !== "active") {
      lines.push({ ...base, optionLabel: [], unitPriceMinor: 0, discountedUnitMinor: 0, offer: null, lineTotalMinor: 0, available: 0, status: "unavailable", attributes: {} });
      continue;
    }
    const activeVariants = p.variants.filter((v) => v.active);
    let unit = p.priceMinor;
    let available: number | null = p.trackStock ? Math.max(0, p.stockQuantity ?? 0) : null;
    let values: Record<string, string> = {};
    if (activeVariants.length > 0 || item.variantId) {
      const v = activeVariants.find((x) => x.id === item.variantId);
      if (!v) {
        lines.push({ ...base, optionLabel: [], unitPriceMinor: p.priceMinor, discountedUnitMinor: p.priceMinor, offer: null, lineTotalMinor: 0, available: 0, status: "unavailable", attributes: {} });
        continue;
      }
      unit = v.priceMinor ?? p.priceMinor;
      available = v.stockQuantity === null ? null : Math.max(0, v.stockQuantity);
      values = (v.attributeValues ?? {}) as Record<string, string>;
    }
    const defs = attrs[p.productTypeId] ?? [];
    const optionLabel = Object.entries(values).map(([k, val]) => {
      const o = defs.find((d) => d.key === k)?.options.find((x) => x.value === val);
      return o ? { ar: o.labelAr, en: o.labelEn ?? null } : { ar: val, en: null };
    });
    const status = available === 0 ? "unavailable" : available !== null && item.qty > available ? "insufficient" : "ok";
    const offer = offerForProduct(offers, p.id, productCats.get(p.id) ?? []);
    const discounted = applyOffer(unit, offer);
    lines.push({
      ...base,
      optionLabel,
      unitPriceMinor: unit,
      discountedUnitMinor: discounted,
      offer: offer && discounted < unit ? { id: offer.id, nameAr: offer.nameAr, nameEn: offer.nameEn } : null,
      lineTotalMinor: status === "unavailable" ? 0 : discounted * item.qty,
      available,
      status,
      attributes: values,
    });
  }
  const ok = lines.filter((l) => l.status !== "unavailable");
  const subtotalMinor = ok.reduce((sum, l) => sum + l.unitPriceMinor * l.qty, 0);
  const itemsTotalMinor = ok.reduce((sum, l) => sum + l.lineTotalMinor, 0);
  return { lines, subtotalMinor, discountMinor: subtotalMinor - itemsTotalMinor, itemsTotalMinor };
}
