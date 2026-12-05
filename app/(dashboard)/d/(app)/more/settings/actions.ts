"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { SOCIAL_NETWORKS } from "@/server/lib/social";
import { saveDeliveryMethod, type DeliveryMethodInput } from "@/server/stores/delivery";
import { isStoreImageUrl } from "@/server/storage/storage";
import { updateStore } from "@/server/stores/settings";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

async function ownerContext() {
  const { user, store } = await requireStoreAccess({ roles: ["owner"] });
  return { userId: user.id, storeId: store.id, ip: await requestClientIp() };
}

/** Empty → null; otherwise the URL must be an image this platform stored for this store. */
function ownImage(value: string, storeId: string): string | null | false {
  if (value.trim() === "") return null;
  return isStoreImageUrl(value, storeId) ? value : false;
}

export async function saveIdentityAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ownerContext();
  const logoUrl = ownImage(text(formData, "logoUrl"), storeId);
  const coverUrl = ownImage(text(formData, "coverUrl"), storeId);
  if (logoUrl === false || coverUrl === false) return { error: "invalid_input" };
  try {
    await updateStore(
      userId,
      storeId,
      {
        nameAr: text(formData, "nameAr"),
        nameEn: text(formData, "nameEn"),
        descriptionAr: text(formData, "descriptionAr"),
        descriptionEn: text(formData, "descriptionEn"),
        primaryColor: text(formData, "primaryColor") || null,
        defaultLocale: text(formData, "defaultLocale") as "ar" | "en",
        logoUrl,
        coverUrl,
      },
      ip,
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveContactAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ownerContext();
  const servicesAr = formData.getAll("serviceAr").map(String);
  const servicesEn = formData.getAll("serviceEn").map(String);
  const services = servicesAr
    .map((ar, i) => ({ ar: ar.trim(), en: (servicesEn[i] ?? "").trim() || undefined }))
    .filter((s) => s.ar.length > 0);
  const socialLinks: Partial<Record<(typeof SOCIAL_NETWORKS)[number], string>> = Object.fromEntries(
    SOCIAL_NETWORKS.map((n) => [n, text(formData, `social_${n}`)]),
  );
  try {
    await updateStore(
      userId,
      storeId,
      {
        contactPhone: text(formData, "contactPhone"),
        whatsappNumber: text(formData, "whatsappNumber"),
        email: text(formData, "email").trim() || null,
        addressAr: text(formData, "addressAr"),
        addressEn: text(formData, "addressEn"),
        mapUrl: text(formData, "mapUrl"),
        socialLinks,
        services,
      },
      ip,
    );
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const deliveryPayload = z.string().max(20_000);

/** The delivery editor posts one method as JSON (city fee rows are dynamic). */
export async function saveDeliveryAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ownerContext();
  try {
    const input = JSON.parse(deliveryPayload.parse(text(formData, "method"))) as DeliveryMethodInput;
    await saveDeliveryMethod(userId, storeId, input, ip);
  } catch (error) {
    return { error: error instanceof SyntaxError ? "invalid_input" : errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
