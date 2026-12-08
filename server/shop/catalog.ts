import "server-only";
import { scopedDb } from "@/server/db/client";
import { listAttributesByType, type AttributeDef } from "@/server/catalog/attributes";
import { getRunningOffers, offerForProduct, publicOffer } from "@/server/offers/pricing";

export type LabelPair = { ar: string; en: string | null };

/** Public view of one active product: photos, price, available options and specifications. */
export async function getStorefrontProduct(storeId: string, productId: string) {
  const db = scopedDb(storeId);
  const p = await db.product.findFirst({
    where: { id: productId, status: "active" },
    include: {
      images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { url: true } },
      variants: { where: { active: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      categories: { select: { categoryId: true } },
    },
  });
  if (!p) return null;
  const offer = offerForProduct(await getRunningOffers(storeId), p.id, p.categories.map((c) => c.categoryId));
  const defs = (await listAttributesByType(storeId))[p.productTypeId] ?? [];
  const axisDefs = defs.filter((d) => d.isVariant);
  const variants = p.variants.map((v) => ({
    id: v.id,
    values: (v.attributeValues ?? {}) as Record<string, string>,
    priceMinor: v.priceMinor ?? p.priceMinor,
    inStock: v.stockQuantity === null || v.stockQuantity > 0,
  }));
  // Only axes and values that appear in the product's active options are offered.
  const axes = axisDefs
    .map((d) => ({
      key: d.key,
      label: { ar: d.labelAr, en: d.labelEn } as LabelPair,
      swatch: d.kind === "color",
      options: d.options
        .filter((o) => variants.some((v) => v.values[d.key] === o.value))
        .map((o) => ({ value: o.value, label: { ar: o.labelAr, en: o.labelEn ?? null } as LabelPair })),
    }))
    .filter((a) => a.options.length > 0);
  const attrs = (p.attributes ?? {}) as Record<string, string | number | string[]>;
  const specs = defs
    .filter((d) => !d.isVariant && attrs[d.key] !== undefined)
    .map((d) => ({ label: { ar: d.labelAr, en: d.labelEn } as LabelPair, value: specValue(d, attrs[d.key]) }));
  return {
    id: p.id,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    descriptionAr: p.descriptionAr,
    descriptionEn: p.descriptionEn,
    priceMinor: p.priceMinor,
    compareAtMinor: p.compareAtMinor,
    images: p.images.map((i) => i.url),
    offer: publicOffer(offer),
    axes,
    variants,
    inStock: variants.length > 0 ? variants.some((v) => v.inStock) : !(p.trackStock && (p.stockQuantity ?? 0) <= 0),
    specs,
  };
}

function specValue(def: AttributeDef, value: string | number | string[]): LabelPair[] {
  const label = (v: string): LabelPair => {
    const o = def.options.find((x) => x.value === v);
    return o ? { ar: o.labelAr, en: o.labelEn ?? null } : { ar: v, en: null };
  };
  if (Array.isArray(value)) return value.map(label);
  if (def.kind === "select" || def.kind === "color") return [label(String(value))];
  return [{ ar: String(value), en: null }];
}

export type StorefrontProduct = NonNullable<Awaited<ReturnType<typeof getStorefrontProduct>>>;
