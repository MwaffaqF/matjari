import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { HEX_COLOR } from "@/server/lib/color";
import { normalizePhone } from "@/server/lib/phone";
import { normalizeMapUrl, normalizeSocialLink, SOCIAL_NETWORKS, type SocialNetwork } from "@/server/lib/social";
import { deleteObject } from "@/server/storage/storage";
import { isUploadedStoreImage } from "@/server/stores/images";

export type SettingsErrorCode = "phone_invalid" | "link_invalid" | "image_invalid";

export class SettingsError extends Error {
  constructor(
    public readonly code: SettingsErrorCode,
    public readonly field?: string,
  ) {
    super(code);
    this.name = "SettingsError";
  }
}

export type StoreService = { ar: string; en?: string };
export type SocialLinks = Partial<Record<SocialNetwork, string>>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable();

/** Fields an owner may change. slug, status, plan, country and currency are deliberately absent. */
export const storePatchSchema = z
  .object({
    nameAr: z.string().trim().min(1).max(80),
    nameEn: optionalText(80),
    descriptionAr: optionalText(500),
    descriptionEn: optionalText(500),
    logoUrl: z.string().max(500).nullable(),
    coverUrl: z.string().max(500).nullable(),
    primaryColor: z.string().regex(HEX_COLOR).nullable(),
    accentColor: z.string().regex(HEX_COLOR).nullable(),
    defaultLocale: z.enum(["ar", "en"]),
    contactPhone: z.string().nullable(),
    whatsappNumber: z.string().nullable(),
    email: z.string().trim().email().max(200).nullable(),
    addressAr: optionalText(200),
    addressEn: optionalText(200),
    mapUrl: z.string().nullable(),
    socialLinks: z.partialRecord(z.enum(SOCIAL_NETWORKS), z.string()),
    services: z
      .array(z.object({ ar: z.string().trim().min(1).max(60), en: z.string().trim().max(60).optional() }))
      .max(12),
  })
  .partial()
  .strict();

export type StorePatch = z.input<typeof storePatchSchema>;

export type StoreSettings = Awaited<ReturnType<typeof getStoreSettings>>;

export async function getStoreSettings(storeId: string) {
  const store = await unscopedDb.store.findUniqueOrThrow({
    where: { id: storeId },
    include: { currency: true, country: { select: { isoCode: true, nameAr: true, nameEn: true } } },
  });
  return {
    ...store,
    socialLinks: (store.socialLinks ?? {}) as SocialLinks,
    services: (Array.isArray(store.services) ? store.services : []) as StoreService[],
  };
}

/**
 * Updates the caller's own store. `storeId` must come from requireStoreAccess(), never from input.
 * Phones are normalized for the store's country; links are canonicalized; the change is audited
 * with only the keys that actually changed.
 */
export async function updateStore(actorId: string, storeId: string, patch: StorePatch, ip?: string | null): Promise<void> {
  const data = storePatchSchema.parse(patch);
  const current = await getStoreSettings(storeId);

  if (data.contactPhone !== undefined && data.contactPhone !== null && data.contactPhone.trim() !== "") {
    const phone = normalizePhone(data.contactPhone, current.country.isoCode);
    if (!phone) throw new SettingsError("phone_invalid", "contactPhone");
    data.contactPhone = phone;
  } else if (data.contactPhone !== undefined) data.contactPhone = null;
  if (data.whatsappNumber !== undefined && data.whatsappNumber !== null && data.whatsappNumber.trim() !== "") {
    const phone = normalizePhone(data.whatsappNumber, current.country.isoCode);
    if (!phone) throw new SettingsError("phone_invalid", "whatsappNumber");
    data.whatsappNumber = phone;
  } else if (data.whatsappNumber !== undefined) data.whatsappNumber = null;
  if (data.mapUrl !== undefined && data.mapUrl !== null && data.mapUrl.trim() !== "") {
    const map = normalizeMapUrl(data.mapUrl);
    if (!map) throw new SettingsError("link_invalid", "mapUrl");
    data.mapUrl = map;
  } else if (data.mapUrl !== undefined) data.mapUrl = null;
  if (data.socialLinks !== undefined) {
    const links: SocialLinks = {};
    for (const [network, raw] of Object.entries(data.socialLinks) as [SocialNetwork, string][]) {
      if (raw.trim() === "") continue;
      const url = normalizeSocialLink(network, raw);
      if (!url) throw new SettingsError("link_invalid", network);
      links[network] = url;
    }
    data.socialLinks = links;
  }
  for (const [field, kind] of [["logoUrl", "logo"], ["coverUrl", "cover"]] as const) {
    const value = data[field];
    if (value === undefined) continue;
    if (value === null || value.trim() === "") {
      data[field] = null;
    } else if (!(await isUploadedStoreImage(storeId, kind, value))) {
      throw new SettingsError("image_invalid", field);
    }
  }
  if (data.services !== undefined) {
    data.services = data.services.map((s) => (s.en ? { ar: s.ar, en: s.en } : { ar: s.ar }));
  }

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const old = (current as Record<string, unknown>)[key];
    if (JSON.stringify(old ?? null) !== JSON.stringify(value ?? null)) {
      before[key] = old ?? null;
      after[key] = value ?? null;
    }
  }
  if (Object.keys(after).length === 0) return;

  await unscopedDb.store.update({ where: { id: storeId }, data: after as Prisma.StoreUpdateInput });
  // Replaced or removed photos are deleted from storage (best effort: the change is already saved).
  for (const field of ["logoUrl", "coverUrl"] as const) {
    const old = before[field];
    if (field in after && typeof old === "string" && old.length > 0) {
      await deleteObject(old).catch((error) => console.error("could not delete replaced image", error));
    }
  }
  await recordAudit({
    actorId,
    storeId,
    action: "store.settings_updated",
    targetType: "store",
    targetId: storeId,
    before,
    after,
    ip: ip ?? undefined,
  });
}
