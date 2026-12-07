"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { addCustomAttribute, deleteCustomAttribute } from "@/server/catalog/attributes";
import { deleteCategory, moveCategory, saveCategory } from "@/server/catalog/categories";
import { addProductImage, deleteProductImage, moveProductImage } from "@/server/catalog/images";
import { saveVariants } from "@/server/catalog/variants";
import { deleteProduct, PRODUCT_STATUSES, saveProduct, setProductInStock, setProductPrice, setProductStatus } from "@/server/catalog/products";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { sectionPath } from "@/server/routing/urls";

const text = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

/** Owner and staff manage the catalog; the store id always comes from the session. */
async function ctx() {
  const { user, store } = await requireStoreAccess();
  return { userId: user.id, storeId: store.id, ip: await requestClientIp() };
}

function done(): FormState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveProductAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  const status = text(formData, "status");
  const qty = text(formData, "stockQuantity").trim();
  const specifications: Record<string, string | string[]> = {};
  for (const key of new Set([...formData.keys()].filter((k) => k.startsWith("spec:")))) {
    const values = formData.getAll(key).map(String);
    specifications[key.slice(5)] = formData.get(`multi:${key.slice(5)}`) === "1" ? values : (values[0] ?? "");
  }
  const id = text(formData, "id") || undefined;
  let savedId: string;
  try {
    ({ id: savedId } = await saveProduct(
      userId,
      storeId,
      {
        id,
        productTypeId: text(formData, "productTypeId"),
        nameAr: text(formData, "nameAr"),
        nameEn: text(formData, "nameEn"),
        descriptionAr: text(formData, "descriptionAr"),
        descriptionEn: text(formData, "descriptionEn"),
        price: text(formData, "price"),
        compareAt: text(formData, "compareAt"),
        sku: text(formData, "sku"),
        categoryIds: formData.getAll("categoryIds").map(String),
        status: (PRODUCT_STATUSES as readonly string[]).includes(status) ? (status as (typeof PRODUCT_STATUSES)[number]) : "draft",
        featured: formData.get("featured") === "on",
        trackStock: formData.get("trackStock") === "on",
        stockQuantity: qty === "" ? null : Number(qty),
        specifications,
      },
      ip,
    ));
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  // A new product goes to its edit page so photos can be added; an edit returns to the list.
  redirect(sectionPath("dashboard", id ? "/products" : `/products/${savedId}?created=1`));
}

export async function addProductImageAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await addProductImage(userId, storeId, text(formData, "productId"), text(formData, "url"));
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function moveProductImageAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await moveProductImage(userId, storeId, text(formData, "imageId"), text(formData, "direction") === "earlier" ? "earlier" : "later");
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function deleteProductImageAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await deleteProductImage(userId, storeId, text(formData, "imageId"));
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function addCustomAttributeAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  const kind = text(formData, "kind");
  try {
    await addCustomAttribute(
      userId,
      storeId,
      {
        productTypeId: text(formData, "productTypeId"),
        labelAr: text(formData, "labelAr"),
        labelEn: text(formData, "labelEn"),
        kind: (["text", "number", "select", "multi_select"].includes(kind) ? kind : "text") as "text",
        options: text(formData, "options").split("\n").map((o) => o.trim()).filter(Boolean),
      },
      ip,
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function deleteCustomAttributeAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  try {
    await deleteCustomAttribute(userId, storeId, text(formData, "id"), ip);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function setStatusAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  const status = text(formData, "status");
  if (status !== "active" && status !== "hidden") return { error: "invalid_input" };
  try {
    await setProductStatus(userId, storeId, text(formData, "productId"), status);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function setStockAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await setProductInStock(userId, storeId, text(formData, "productId"), text(formData, "inStock") === "true");
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function setPriceAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await setProductPrice(userId, storeId, text(formData, "productId"), text(formData, "price"));
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function deleteProductAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  try {
    await deleteProduct(userId, storeId, text(formData, "productId"), ip);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  redirect(sectionPath("dashboard", "/products"));
}

export async function saveCategoryAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  try {
    await saveCategory(
      userId,
      storeId,
      {
        id: text(formData, "id") || undefined,
        nameAr: text(formData, "nameAr"),
        nameEn: text(formData, "nameEn"),
        parentId: text(formData, "parentId"),
        visible: formData.get("visible") === "on",
      },
      ip,
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function moveCategoryAction(formData: FormData): Promise<FormState> {
  const { userId, storeId } = await ctx();
  try {
    await moveCategory(userId, storeId, text(formData, "id"), text(formData, "direction") === "up" ? "up" : "down");
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

export async function deleteCategoryAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  try {
    await deleteCategory(userId, storeId, text(formData, "id"), ip);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  return done();
}

/** The variants editor posts the table as JSON (rows are generated in the browser). */
export async function saveVariantsAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ctx();
  try {
    const payload = text(formData, "rows");
    if (payload.length > 50_000) return { error: "invalid_input" };
    await saveVariants(userId, storeId, text(formData, "productId"), { rows: JSON.parse(payload) }, ip);
  } catch (error) {
    return { error: error instanceof SyntaxError ? "invalid_input" : errorKeyFor(error) };
  }
  return done();
}
