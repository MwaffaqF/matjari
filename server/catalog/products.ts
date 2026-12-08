import "server-only";
import { getRunningOffers, offerForProduct, publicOffer } from "@/server/offers/pricing";
import { z } from "zod";
import type { ProductStatus } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { parseMoneyInput } from "@/server/lib/money";
import { validateSpecifications } from "./attributes";
import { CatalogError } from "./categories";
import { deleteImageFiles, listProductImages } from "./images";
import { productOutOfStock } from "./variants";

export const PRODUCT_STATUSES = ["draft", "active", "hidden"] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const productSchema = z.object({
  id: z.string().min(1).optional(),
  productTypeId: z.string().min(1),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: optionalText(120),
  descriptionAr: optionalText(3000),
  descriptionEn: optionalText(3000),
  price: z.string().max(40),
  compareAt: z.string().max(40).optional(),
  sku: optionalText(64),
  categoryIds: z.array(z.string().min(1)).max(20),
  status: z.enum(PRODUCT_STATUSES),
  featured: z.boolean(),
  trackStock: z.boolean(),
  stockQuantity: z.number().int().min(0).max(1_000_000).nullable(),
  specifications: z.record(z.string(), z.unknown()).optional(),
});

export type ProductInput = z.input<typeof productSchema>;

async function storeCurrency(storeId: string) {
  return (await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } })).currency;
}

/** Strips a currency symbol/code around an amount, then parses it with the currency's decimals. */
export function parsePrice(input: string, currency: { decimals: number; symbolAr: string; symbolEn: string; code: string }): number | null {
  let s = input.trim();
  for (const sym of [currency.symbolAr, currency.symbolEn, currency.code].filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (s.startsWith(sym)) s = s.slice(sym.length);
    if (s.endsWith(sym)) s = s.slice(0, -sym.length);
  }
  return parseMoneyInput(s.trim(), currency.decimals);
}

/** Creates or updates a product and its categories in one transaction. */
export async function saveProduct(actorId: string, storeId: string, input: ProductInput, ip?: string | null): Promise<{ id: string }> {
  const data = productSchema.parse(input);
  const currency = await storeCurrency(storeId);
  const priceMinor = parsePrice(data.price, currency);
  if (priceMinor === null) throw new CatalogError("price_invalid");
  let compareAtMinor: number | null = null;
  if (data.compareAt && data.compareAt.trim() !== "") {
    compareAtMinor = parsePrice(data.compareAt, currency);
    if (compareAtMinor === null || compareAtMinor <= priceMinor) throw new CatalogError("compare_at_invalid");
  }
  if (!(await unscopedDb.productType.findUnique({ where: { id: data.productTypeId }, select: { id: true } }))) {
    throw new CatalogError("type_invalid");
  }
  const db = scopedDb(storeId);
  const categoryIds = [...new Set(data.categoryIds)];
  if (categoryIds.length > 0 && (await db.category.count({ where: { id: { in: categoryIds } } })) !== categoryIds.length) {
    throw new CatalogError("category_invalid");
  }

  const attributes = await validateSpecifications(storeId, data.productTypeId, data.specifications ?? {});
  const fields = {
    productTypeId: data.productTypeId,
    attributes,
    nameAr: data.nameAr,
    nameEn: data.nameEn,
    descriptionAr: data.descriptionAr,
    descriptionEn: data.descriptionEn,
    priceMinor,
    compareAtMinor,
    sku: data.sku,
    status: data.status,
    featured: data.featured,
    trackStock: data.trackStock,
    stockQuantity: data.trackStock ? (data.stockQuantity ?? 0) : null,
  };
  const saved = await db.$transaction(async (tx) => {
    let id = data.id;
    if (id) {
      const res = await tx.product.updateMany({ where: { id }, data: fields });
      if (res.count === 0) throw new CatalogError("not_found");
      await tx.productCategory.deleteMany({ where: { productId: id } });
    } else {
      id = (await tx.product.create({ data: fields })).id;
    }
    if (categoryIds.length > 0) {
      await tx.productCategory.createMany({ data: categoryIds.map((categoryId) => ({ productId: id!, categoryId })) });
    }
    return { id };
  });
  await recordAudit({
    actorId,
    storeId,
    action: data.id ? "catalog.product_updated" : "catalog.product_created",
    targetType: "product",
    targetId: saved.id,
    after: { ...fields, categoryIds },
    ip: ip ?? undefined,
  });
  return saved;
}

export type ProductFilter = { q?: string; categoryId?: string; status?: ProductStatus; outOfStock?: boolean };

/** Products of the store for the dashboard list, newest first. */
export async function listProducts(storeId: string, filter: ProductFilter = {}) {
  const q = filter.q?.trim();
  const rows = await scopedDb(storeId).product.findMany({
    where: {
      ...(q ? { OR: [{ nameAr: { contains: q, mode: "insensitive" } }, { nameEn: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }] } : {}),
      ...(filter.categoryId ? { categories: { some: { categoryId: filter.categoryId } } } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.outOfStock ? { trackStock: true, stockQuantity: { lte: 0 } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    include: {
      categories: { select: { categoryId: true } },
      images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      variants: { select: { active: true, stockQuantity: true } },
    },
  });
  return rows.map(({ categories, images, variants, ...p }) => ({
    ...p,
    categoryIds: categories.map((c) => c.categoryId),
    coverUrl: images[0]?.url ?? null,
    variantCount: variants.filter((v) => v.active).length,
    outOfStock: productOutOfStock(p, variants),
  }));
}

export async function getProduct(storeId: string, id: string) {
  const p = await scopedDb(storeId).product.findFirst({ where: { id }, include: { categories: { select: { categoryId: true } } } });
  if (!p) return null;
  const { categories, ...rest } = p;
  return { ...rest, categoryIds: categories.map((c) => c.categoryId) };
}

export function isOutOfStock(p: { trackStock: boolean; stockQuantity: number | null }): boolean {
  return p.trackStock && (p.stockQuantity ?? 0) <= 0;
}

/** Quick status change from the list (show / hide). */
export async function setProductStatus(actorId: string, storeId: string, id: string, status: ProductStatus): Promise<void> {
  const res = await scopedDb(storeId).product.updateMany({ where: { id }, data: { status } });
  if (res.count === 0) throw new CatalogError("not_found");
  await recordAudit({ actorId, storeId, action: "catalog.product_status", targetType: "product", targetId: id, after: { status } });
}

/**
 * Quick "in / out of stock" from the list. Out of stock = track stock with quantity 0. In stock: a
 * tracked product gets quantity 1 if it was 0 (owner can set the real number in the form); an
 * untracked product is always in stock.
 */
export async function setProductInStock(actorId: string, storeId: string, id: string, inStock: boolean): Promise<void> {
  const db = scopedDb(storeId);
  const p = await db.product.findFirst({ where: { id } });
  if (!p) throw new CatalogError("not_found");
  const data = inStock
    ? p.trackStock && (p.stockQuantity ?? 0) <= 0
      ? { stockQuantity: 1 }
      : {}
    : { trackStock: true, stockQuantity: 0 };
  if (Object.keys(data).length > 0) await db.product.updateMany({ where: { id }, data });
  await recordAudit({ actorId, storeId, action: "catalog.product_stock", targetType: "product", targetId: id, after: { inStock } });
}

export async function setProductPrice(actorId: string, storeId: string, id: string, price: string): Promise<void> {
  const db = scopedDb(storeId);
  const p = await db.product.findFirst({ where: { id } });
  if (!p) throw new CatalogError("not_found");
  const priceMinor = parsePrice(price, await storeCurrency(storeId));
  if (priceMinor === null) throw new CatalogError("price_invalid");
  const compareAtMinor = p.compareAtMinor !== null && p.compareAtMinor <= priceMinor ? null : p.compareAtMinor;
  await db.product.updateMany({ where: { id }, data: { priceMinor, compareAtMinor } });
  await recordAudit({ actorId, storeId, action: "catalog.product_price", targetType: "product", targetId: id, before: { priceMinor: p.priceMinor }, after: { priceMinor, compareAtMinor } });
}

export async function deleteProduct(actorId: string, storeId: string, id: string, ip?: string | null): Promise<void> {
  const urls = (await listProductImages(storeId, id)).map((i) => i.url);
  const res = await scopedDb(storeId).product.deleteMany({ where: { id } });
  if (res.count === 0) throw new CatalogError("not_found");
  // Files go only after the rows (cascade) are gone, so a failed delete never leaves broken photos.
  await deleteImageFiles(urls);
  await recordAudit({ actorId, storeId, action: "catalog.product_deleted", targetType: "product", targetId: id, ip: ip ?? undefined });
}

/** Active products for the public storefront (optionally one category, including its sub-categories). */
export async function listStorefrontProducts(storeId: string, categoryId?: string) {
  const db = scopedDb(storeId);
  const offers = await getRunningOffers(storeId);
  let categoryIds: string[] | undefined;
  if (categoryId) {
    const cats = await db.category.findMany({ where: { visible: true, OR: [{ id: categoryId }, { parentId: categoryId }] }, select: { id: true } });
    categoryIds = cats.map((c) => c.id);
  }
  const rows = await db.product.findMany({
    where: { status: "active", ...(categoryIds ? { categories: { some: { categoryId: { in: categoryIds } } } } : {}) },
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    take: 120,
    include: {
      images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      variants: { select: { active: true, stockQuantity: true } },
      categories: { select: { categoryId: true } },
    },
  });
  return rows.map(({ images, variants, categories, ...p }) => ({
    id: p.id,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    priceMinor: p.priceMinor,
    compareAtMinor: p.compareAtMinor,
    outOfStock: productOutOfStock(p, variants),
    coverUrl: images[0]?.url ?? null,
    offer: publicOffer(offerForProduct(offers, p.id, categories.map((c) => c.categoryId))),
  }));
}

/** Visible top-level categories that contain at least one active product (directly or via a child). */
export async function listStorefrontCategories(storeId: string) {
  const cats = await scopedDb(storeId).category.findMany({
    where: { visible: true, parentId: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      nameAr: true,
      nameEn: true,
      products: { where: { product: { status: "active" } }, take: 1, select: { productId: true } },
      children: { where: { visible: true }, select: { products: { where: { product: { status: "active" } }, take: 1, select: { productId: true } } } },
    },
  });
  return cats
    .filter((c) => c.products.length > 0 || c.children.some((ch) => ch.products.length > 0))
    .map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn }));
}
