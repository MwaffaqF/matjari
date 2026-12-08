"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { sectionPath } from "@/server/routing/urls";
import { deleteOffer, saveOffer, setOfferActive, type OfferConflict } from "@/server/offers/offers";

const text = (fd: FormData, name: string) => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

export type SaveOfferState = { status: "saved"; id: string } | { status: "conflicts"; conflicts: OfferConflict[] } | { status: "error"; error: ErrorKey; field?: string };

/** Owner and staff manage offers; the store id always comes from the session. */
export async function saveOfferAction(formData: FormData): Promise<SaveOfferState> {
  const { user, store } = await requireStoreAccess();
  const resolve = text(formData, "resolve");
  try {
    const res = await saveOffer(
      user.id,
      store.id,
      {
        id: text(formData, "id") || undefined,
        nameAr: text(formData, "nameAr"),
        nameEn: text(formData, "nameEn"),
        type: text(formData, "type") === "fixed_amount" ? "fixed_amount" : "percentage",
        value: text(formData, "value"),
        target: (["all_products", "categories", "products"] as const).find((t) => t === text(formData, "target")) ?? "all_products",
        categoryIds: formData.getAll("categoryIds").map(String),
        productIds: formData.getAll("productIds").map(String),
        startsAt: text(formData, "startsAt"),
        endsAt: text(formData, "endsAt"),
        occasionAr: text(formData, "occasionAr"),
        occasionEn: text(formData, "occasionEn"),
        bannerUrl: text(formData, "bannerUrl"),
        showBanner: formData.get("showBanner") === "on",
        active: formData.get("active") !== "off",
        resolve: resolve === "move" || resolve === "keep" ? resolve : "ask",
      },
      await requestClientIp(),
    );
    if (res.status === "saved") revalidatePath("/", "layout");
    return res;
  } catch (error) {
    const field = error && typeof error === "object" && "field" in error ? (error as { field?: string }).field : undefined;
    return { status: "error", error: errorKeyFor(error), ...(field ? { field } : {}) };
  }
}

export async function setOfferActiveAction(formData: FormData): Promise<FormState> {
  const { user, store } = await requireStoreAccess();
  try {
    await setOfferActive(user.id, store.id, text(formData, "id"), text(formData, "active") === "1", await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteOfferAction(formData: FormData): Promise<FormState> {
  const { user, store } = await requireStoreAccess();
  try {
    await deleteOffer(user.id, store.id, text(formData, "id"), await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  redirect(sectionPath("dashboard", "/offers"));
}
