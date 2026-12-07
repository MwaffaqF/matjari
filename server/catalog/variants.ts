import "server-only";
import { z } from "zod";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { listAttributesByType, type AttributeDef } from "./attributes";
import { CatalogError } from "./categories";
import { parsePrice } from "./products";

export const MAX_VARIANTS = 100;

/** Stable identity of a combination, e.g. {"color":"black","size":"42"} regardless of key order. */
export function comboKey(values: Record<string, string>): string {
  return JSON.stringify(Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))));
}

/** Every combination of the chosen values, in the given attribute order. */
export function combinations(axes: { key: string; values: string[] }[]): Record<string, string>[] {
  return axes.reduce<Record<string, string>[]>(
    (acc, axis) => acc.flatMap((combo) => axis.values.map((v) => ({ ...combo, [axis.key]: v }))),
    [{}],
  ).filter((c) => Object.keys(c).length > 0);
}

/** The product type's variant attributes (e.g. size, colour) and the product's current variants. */
export async function getVariantSetup(storeId: string, productId: string): Promise<{ axes: AttributeDef[]; variants: { id: string; values: Record<string, string>; priceMinor: number | null; stockQuantity: number | null; active: boolean }[] }> {
  const product = await scopedDb(storeId).product.findFirst({ where: { id: productId }, select: { productTypeId: true } });
  if (!product) throw new CatalogError("not_found");
  const axes = ((await listAttributesByType(storeId))[product.productTypeId] ?? []).filter((d) => d.isVariant);
  const rows = await scopedDb(storeId).productVariant.findMany({ where: { productId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return {
    axes,
    variants: rows.map((v) => ({
      id: v.id,
      values: (v.attributeValues ?? {}) as Record<string, string>,
      priceMinor: v.priceMinor,
      stockQuantity: v.stockQuantity,
      active: v.active,
    })),
  };
}

const rowSchema = z.object({
  values: z.record(z.string(), z.string()),
  price: z.string().max(40).optional(),
  stock: z.string().max(10).optional(),
  active: z.boolean(),
});
const variantsSchema = z.object({ rows: z.array(rowSchema).max(MAX_VARIANTS) });

/**
 * Saves the product's variant table. Each row is one combination of the type's variant attributes
 * (every axis set, values from its options). Matching combinations are updated, new ones created,
 * and combinations no longer listed are deactivated (never deleted: orders reference them).
 */
export async function saveVariants(actorId: string, storeId: string, productId: string, input: z.input<typeof variantsSchema>, ip?: string | null): Promise<void> {
  const data = variantsSchema.parse(input);
  const db = scopedDb(storeId);
  const product = await db.product.findFirst({ where: { id: productId }, select: { productTypeId: true } });
  if (!product) throw new CatalogError("not_found");
  const axes = ((await listAttributesByType(storeId))[product.productTypeId] ?? []).filter((d) => d.isVariant);
  const currency = (await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } })).currency;

  const seen = new Set<string>();
  const usedAxes = new Set<string>();
  const parsed = data.rows.map((row) => {
    const keys = Object.keys(row.values);
    for (const key of keys) {
      const axis = axes.find((a) => a.key === key);
      if (!axis || !axis.options.some((o) => o.value === row.values[key])) throw new CatalogError("variant_invalid");
      usedAxes.add(key);
    }
    if (keys.length === 0) throw new CatalogError("variant_invalid");
    const key = comboKey(row.values);
    if (seen.has(key)) throw new CatalogError("variant_invalid");
    seen.add(key);
    let priceMinor: number | null = null;
    if (row.price && row.price.trim() !== "") {
      priceMinor = parsePrice(row.price, currency);
      if (priceMinor === null) throw new CatalogError("price_invalid");
    }
    let stockQuantity: number | null = null;
    if (row.stock && row.stock.trim() !== "") {
      const n = Number(row.stock.trim());
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new CatalogError("variant_invalid");
      stockQuantity = n;
    }
    return { key, values: JSON.parse(key) as Record<string, string>, priceMinor, stockQuantity, active: row.active };
  });
  // All rows must use the same set of axes (e.g. every row has size AND colour).
  if (parsed.some((r) => Object.keys(r.values).length !== usedAxes.size)) throw new CatalogError("variant_invalid");

  const existing = await db.productVariant.findMany({ where: { productId } });
  const byKey = new Map(existing.map((v) => [comboKey((v.attributeValues ?? {}) as Record<string, string>), v]));
  await db.$transaction(async (tx) => {
    for (const r of parsed) {
      const match = byKey.get(r.key);
      const fields = { priceMinor: r.priceMinor, stockQuantity: r.stockQuantity, active: r.active };
      if (match) await tx.productVariant.updateMany({ where: { id: match.id }, data: fields });
      else await tx.productVariant.create({ data: { productId, attributeValues: r.values, ...fields } });
    }
    const stale = existing.filter((v) => !seen.has(comboKey((v.attributeValues ?? {}) as Record<string, string>))).map((v) => v.id);
    if (stale.length > 0) await tx.productVariant.updateMany({ where: { id: { in: stale } }, data: { active: false } });
  });
  await recordAudit({ actorId, storeId, action: "catalog.variants_saved", targetType: "product", targetId: productId, after: { rows: parsed.length }, ip: ip ?? undefined });
}

/** Out of stock when tracked stock is 0, or when the product has active variants and none of them has stock left. */
export function productOutOfStock(p: { trackStock: boolean; stockQuantity: number | null }, variants: { active: boolean; stockQuantity: number | null }[]): boolean {
  const active = variants.filter((v) => v.active);
  if (active.length > 0) return active.every((v) => v.stockQuantity !== null && v.stockQuantity <= 0);
  return p.trackStock && (p.stockQuantity ?? 0) <= 0;
}
