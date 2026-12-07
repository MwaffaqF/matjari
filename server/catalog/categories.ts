import "server-only";
import { z } from "zod";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb } from "@/server/db/client";

export type CatalogErrorCode =
  | "not_found"
  | "parent_invalid"
  | "has_children"
  | "price_invalid"
  | "compare_at_invalid"
  | "category_invalid"
  | "type_invalid"
  | "attribute_invalid"
  | "attribute_duplicate"
  | "image_invalid"
  | "too_many_images"
  | "variant_invalid";

export class CatalogError extends Error {
  constructor(public readonly code: CatalogErrorCode) {
    super(code);
    this.name = "CatalogError";
  }
}

export type CategoryRow = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  parentId: string | null;
  visible: boolean;
  sortOrder: number;
  productCount: number;
  children: CategoryRow[];
};

/** Categories as a one-level tree (top-level in order, each with its children in order). */
export async function listCategories(storeId: string): Promise<CategoryRow[]> {
  const rows = await scopedDb(storeId).category.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    include: { _count: { select: { products: true } } },
  });
  const toRow = (c: (typeof rows)[number]): CategoryRow => ({
    id: c.id,
    nameAr: c.nameAr,
    nameEn: c.nameEn,
    parentId: c.parentId,
    visible: c.visible,
    sortOrder: c.sortOrder,
    productCount: c._count.products,
    children: [],
  });
  const top = rows.filter((c) => !c.parentId).map(toRow);
  const byId = new Map(top.map((c) => [c.id, c]));
  for (const c of rows) if (c.parentId) byId.get(c.parentId)?.children.push(toRow(c));
  return top;
}

const categorySchema = z.object({
  id: z.string().min(1).optional(),
  nameAr: z.string().trim().min(1).max(60),
  nameEn: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => (v ? v : null)),
  parentId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  visible: z.boolean(),
});

export type CategoryInput = z.input<typeof categorySchema>;

/** Creates or updates a category. A parent must be a top-level category of the same store. */
export async function saveCategory(actorId: string, storeId: string, input: CategoryInput, ip?: string | null): Promise<{ id: string }> {
  const data = categorySchema.parse(input);
  const db = scopedDb(storeId);
  if (data.parentId) {
    if (data.parentId === data.id) throw new CatalogError("parent_invalid");
    const parent = await db.category.findFirst({ where: { id: data.parentId, parentId: null } });
    if (!parent) throw new CatalogError("parent_invalid");
    if (data.id && (await db.category.count({ where: { parentId: data.id } })) > 0) throw new CatalogError("has_children");
  }
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, parentId: data.parentId, visible: data.visible };
  let id = data.id;
  if (id) {
    const res = await db.category.updateMany({ where: { id }, data: fields });
    if (res.count === 0) throw new CatalogError("not_found");
  } else {
    const last = await db.category.aggregate({ where: { parentId: data.parentId }, _max: { sortOrder: true } });
    id = (await db.category.create({ data: { ...fields, sortOrder: (last._max.sortOrder ?? -1) + 1 } })).id;
  }
  await recordAudit({ actorId, storeId, action: "catalog.category_saved", targetType: "category", targetId: id, after: fields, ip: ip ?? undefined });
  return { id };
}

/** Moves a category one place up or down among its siblings. */
export async function moveCategory(actorId: string, storeId: string, id: string, direction: "up" | "down"): Promise<void> {
  const db = scopedDb(storeId);
  const current = await db.category.findFirst({ where: { id } });
  if (!current) throw new CatalogError("not_found");
  const siblings = await db.category.findMany({
    where: { parentId: current.parentId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const index = siblings.findIndex((c) => c.id === id);
  const swapWith = siblings[direction === "up" ? index - 1 : index + 1];
  if (!swapWith) return;
  const order = siblings.map((c) => c.id);
  [order[index], order[siblings.indexOf(swapWith)]] = [order[siblings.indexOf(swapWith)], order[index]];
  await db.$transaction(order.map((cid, i) => db.category.updateMany({ where: { id: cid }, data: { sortOrder: i } })));
  await recordAudit({ actorId, storeId, action: "catalog.category_moved", targetType: "category", targetId: id, after: { direction } });
}

/** Deletes a category without sub-categories; its products simply leave it. */
export async function deleteCategory(actorId: string, storeId: string, id: string, ip?: string | null): Promise<void> {
  const db = scopedDb(storeId);
  if ((await db.category.count({ where: { parentId: id } })) > 0) throw new CatalogError("has_children");
  const res = await db.category.deleteMany({ where: { id } });
  if (res.count === 0) throw new CatalogError("not_found");
  await recordAudit({ actorId, storeId, action: "catalog.category_deleted", targetType: "category", targetId: id, ip: ip ?? undefined });
}
