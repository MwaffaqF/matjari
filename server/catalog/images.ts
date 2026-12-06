import "server-only";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb } from "@/server/db/client";
import { deleteObject } from "@/server/storage/storage";
import { isUploadedStoreImage } from "@/server/stores/images";
import { CatalogError } from "./categories";

export const MAX_PRODUCT_IMAGES = 8;

export async function listProductImages(storeId: string, productId: string) {
  return scopedDb(storeId).productImage.findMany({ where: { productId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

/** Attaches an uploaded photo to a product (must be this store's upload of kind "product"). */
export async function addProductImage(actorId: string, storeId: string, productId: string, url: string): Promise<{ id: string }> {
  const db = scopedDb(storeId);
  if (!(await db.product.findFirst({ where: { id: productId }, select: { id: true } }))) throw new CatalogError("not_found");
  if (!(await isUploadedStoreImage(storeId, "product", url))) throw new CatalogError("image_invalid");
  const count = await db.productImage.count({ where: { productId } });
  if (count >= MAX_PRODUCT_IMAGES) throw new CatalogError("too_many_images");
  if ((await db.productImage.count({ where: { url } })) > 0) throw new CatalogError("image_invalid");
  const last = await db.productImage.aggregate({ where: { productId }, _max: { sortOrder: true } });
  const row = await db.productImage.create({ data: { productId, url, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  await recordAudit({ actorId, storeId, action: "catalog.image_added", targetType: "product", targetId: productId, after: { url } });
  return { id: row.id };
}

/** Moves a photo one place earlier/later; the first photo is the product's cover. */
export async function moveProductImage(actorId: string, storeId: string, imageId: string, direction: "earlier" | "later"): Promise<void> {
  const db = scopedDb(storeId);
  const img = await db.productImage.findFirst({ where: { id: imageId } });
  if (!img) throw new CatalogError("not_found");
  const all = await listProductImages(storeId, img.productId);
  const i = all.findIndex((x) => x.id === imageId);
  const j = direction === "earlier" ? i - 1 : i + 1;
  if (j < 0 || j >= all.length) return;
  const order = all.map((x) => x.id);
  [order[i], order[j]] = [order[j], order[i]];
  await db.$transaction(order.map((id, k) => db.productImage.updateMany({ where: { id }, data: { sortOrder: k } })));
  await recordAudit({ actorId, storeId, action: "catalog.image_moved", targetType: "product", targetId: img.productId, after: { imageId, direction } });
}

/** Removes a photo from the product and deletes the file from storage. */
export async function deleteProductImage(actorId: string, storeId: string, imageId: string): Promise<void> {
  const db = scopedDb(storeId);
  const img = await db.productImage.findFirst({ where: { id: imageId } });
  if (!img) throw new CatalogError("not_found");
  await db.productImage.deleteMany({ where: { id: imageId } });
  await deleteObject(img.url).catch((error) => console.error("could not delete product image", error));
  await recordAudit({ actorId, storeId, action: "catalog.image_deleted", targetType: "product", targetId: img.productId, after: { url: img.url } });
}

/** Deletes the storage files of a product's photos (call before deleting the product). */
export async function deleteAllProductImageFiles(storeId: string, productId: string): Promise<void> {
  for (const img of await listProductImages(storeId, productId)) {
    await deleteObject(img.url).catch((error) => console.error("could not delete product image", error));
  }
}
