"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import {
  deletePlatformAttribute,
  saveAddOn,
  saveCity,
  saveCountry,
  saveCurrency,
  savePlan,
  savePlatformAttribute,
  saveProductType,
  setSupportWhatsapp,
} from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { sectionPath } from "@/server/routing/urls";

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.slice(0, 5000) : "";
};
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const opt = (fd: FormData, k: string) => text(fd, k) || undefined;

async function run(fn: (adminId: string, ip: string | null) => Promise<unknown>): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  try {
    await fn(admin.id, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Platform reference data: admins only. */
export async function savePlanAction(fd: FormData): Promise<FormState> {
  return run((id, ip) =>
    savePlan(id, { id: opt(fd, "id"), key: opt(fd, "key"), nameAr: text(fd, "nameAr"), nameEn: text(fd, "nameEn"), features: fd.getAll("features").map(String) as never, staffLimit: text(fd, "staffLimit"), isDefault: on(fd, "isDefault") }, ip),
  );
}
export async function saveAddOnAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => saveAddOn(id, { featureKey: text(fd, "featureKey") as never, nameAr: text(fd, "nameAr"), nameEn: text(fd, "nameEn") }, ip));
}
export async function saveProductTypeAction(fd: FormData): Promise<FormState> {
  let created: string | undefined;
  const res = await run(async (id, ip) => {
    const r = await saveProductType(id, { id: opt(fd, "id"), key: opt(fd, "key"), nameAr: text(fd, "nameAr"), nameEn: text(fd, "nameEn"), sortOrder: text(fd, "sortOrder") || 0 }, ip);
    if (!fd.get("id")) created = r.id;
  });
  if (created) redirect(sectionPath("admin", `/settings/product-types/${created}`));
  return res;
}
export async function saveAttributeAction(fd: FormData): Promise<FormState> {
  return run((id, ip) =>
    savePlatformAttribute(
      id,
      {
        id: opt(fd, "id"),
        productTypeId: text(fd, "productTypeId"),
        key: opt(fd, "key"),
        labelAr: text(fd, "labelAr"),
        labelEn: text(fd, "labelEn"),
        kind: text(fd, "kind") as never,
        options: text(fd, "options"),
        isVariant: on(fd, "isVariant"),
        required: on(fd, "required"),
        sortOrder: text(fd, "sortOrder") || 0,
      },
      ip,
    ),
  );
}
export async function deleteAttributeAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => deletePlatformAttribute(id, text(fd, "id"), ip));
}
export async function saveCountryAction(fd: FormData): Promise<FormState> {
  return run((id, ip) =>
    saveCountry(id, { id: opt(fd, "id"), isoCode: opt(fd, "isoCode"), nameAr: text(fd, "nameAr"), nameEn: text(fd, "nameEn"), phoneCode: text(fd, "phoneCode"), enabled: on(fd, "enabled"), currencyIds: fd.getAll("currencyIds").map(String) }, ip),
  );
}
export async function saveCityAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => saveCity(id, { id: opt(fd, "id"), countryId: text(fd, "countryId"), nameAr: text(fd, "nameAr"), nameEn: text(fd, "nameEn"), enabled: on(fd, "enabled"), sortOrder: text(fd, "sortOrder") || 0 }, ip));
}
export async function saveCurrencyAction(fd: FormData): Promise<FormState> {
  return run((id, ip) =>
    saveCurrency(
      id,
      {
        id: opt(fd, "id"),
        code: opt(fd, "code"),
        nameAr: text(fd, "nameAr"),
        nameEn: text(fd, "nameEn"),
        symbolAr: text(fd, "symbolAr"),
        symbolEn: text(fd, "symbolEn"),
        decimals: text(fd, "decimals"),
        symbolPosition: text(fd, "symbolPosition") === "before" ? "before" : "after",
        enabled: on(fd, "enabled"),
      },
      ip,
    ),
  );
}
export async function saveSupportWhatsappAction(fd: FormData): Promise<FormState> {
  return run((id, ip) => setSupportWhatsapp(id, text(fd, "supportWhatsapp"), ip));
}
