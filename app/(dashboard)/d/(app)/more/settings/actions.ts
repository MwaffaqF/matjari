"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireStoreAccess } from "@/server/auth/guards";
import { errorKeyFor, type ErrorKey } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { SOCIAL_NETWORKS } from "@/server/lib/social";
import { saveDeliveryMethod, type DeliveryMethodInput } from "@/server/stores/delivery";
import { getStoreSettings, updateStore } from "@/server/stores/settings";
import { addStaff, removeStaff } from "@/server/stores/staff";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

async function ownerContext() {
  const { user, store } = await requireStoreAccess({ roles: ["owner"] });
  return { userId: user.id, storeId: store.id, ip: await requestClientIp() };
}

export async function saveIdentityAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ownerContext();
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
        accentColor: text(formData, "accentColor") || null,
        defaultLocale: text(formData, "defaultLocale") as "ar" | "en",
        logoUrl: text(formData, "logoUrl") || null,
        coverUrl: text(formData, "coverUrl") || null,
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

export type AddStaffResult =
  | { ok: true; name: string; identifier: string; tempPassword: string | null }
  | { ok: false; error: ErrorKey };

export async function addStaffAction(formData: FormData): Promise<AddStaffResult> {
  const { userId, storeId, ip } = await ownerContext();
  const name = text(formData, "name");
  const identifier = text(formData, "identifier");
  try {
    const store = await getStoreSettings(storeId);
    const { tempPassword } = await addStaff(userId, storeId, { name, identifier, countryIso: store.country.isoCode }, ip);
    revalidatePath("/", "layout");
    return { ok: true, name: name.trim(), identifier: identifier.trim(), tempPassword };
  } catch (error) {
    return { ok: false, error: errorKeyFor(error) };
  }
}

export async function removeStaffAction(formData: FormData): Promise<FormState> {
  const { userId, storeId, ip } = await ownerContext();
  try {
    await removeStaff(userId, storeId, text(formData, "userId"), ip);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
