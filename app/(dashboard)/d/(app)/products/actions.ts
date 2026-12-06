"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { deleteCategory, moveCategory, saveCategory } from "@/server/catalog/categories";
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
  try {
    await saveProduct(
      userId,
      storeId,
      {
        id: text(formData, "id") || undefined,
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
      },
      ip,
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  redirect(sectionPath("dashboard", "/products"));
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
