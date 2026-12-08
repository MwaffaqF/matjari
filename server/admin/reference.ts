import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { FEATURE_KEYS } from "@/server/features/features";
import { normalizePhone } from "@/server/lib/phone";
import { assertPlatformAdmin } from "./guard";

/**
 * Platform reference data, edited by admins only: plans, add-ons, product types and their
 * attributes, countries, cities, currencies and platform settings. Every change is audited.
 */
export type ReferenceErrorCode = "not_found" | "key_taken" | "key_invalid" | "default_required" | "decimals_locked" | "phone_invalid" | "options_required";

export class ReferenceError extends Error {
  constructor(public readonly code: ReferenceErrorCode) {
    super(code);
    this.name = "ReferenceError";
  }
}

const name = z.string().trim().min(1).max(60);
const optionalName = z
  .string()
  .trim()
  .max(60)
  .optional()
  .transform((v) => (v ? v : null));

async function audit(actorId: string, action: string, targetType: string, targetId: string, after: unknown, ip?: string | null) {
  await recordAudit({ actorId, action, targetType, targetId, after, ip: ip ?? undefined });
}

/* ---------- Plans and add-ons ---------- */

export const planSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  key: z.string().trim().regex(/^[a-z][a-z0-9_-]{1,29}$/).optional(),
  nameAr: name,
  nameEn: name,
  features: z.array(z.enum(FEATURE_KEYS)).max(FEATURE_KEYS.length),
  staffLimit: z.coerce.number().int().min(1).max(50),
  isDefault: z.boolean(),
});

/** Creates or edits a plan. Exactly one plan is the default (given to new stores). */
export async function savePlan(actorId: string, input: z.input<typeof planSchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = planSchema.parse(input);
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, features: [...new Set(data.features)], staffLimit: data.staffLimit, isDefault: data.isDefault };
  const id = await unscopedDb.$transaction(async (tx) => {
    let planId = data.id;
    if (planId) {
      const current = await tx.plan.findUnique({ where: { id: planId } });
      if (!current) throw new ReferenceError("not_found");
      if (current.isDefault && !data.isDefault) throw new ReferenceError("default_required");
      await tx.plan.update({ where: { id: planId }, data: fields });
    } else {
      if (!data.key) throw new ReferenceError("key_invalid");
      if (await tx.plan.findUnique({ where: { key: data.key } })) throw new ReferenceError("key_taken");
      planId = (await tx.plan.create({ data: { key: data.key, ...fields } })).id;
    }
    if (data.isDefault) await tx.plan.updateMany({ where: { NOT: { id: planId } }, data: { isDefault: false } });
    return planId;
  });
  await audit(actorId, data.id ? "platform.plan_updated" : "platform.plan_created", "plan", id, fields, ip);
  return { id };
}

export const addOnSchema = z.object({ featureKey: z.enum(FEATURE_KEYS), nameAr: name, nameEn: name });

/** Names the add-on of a feature key (creating it if needed): stores can then get it per store. */
export async function saveAddOn(actorId: string, input: z.input<typeof addOnSchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = addOnSchema.parse(input);
  await unscopedDb.addOn.upsert({ where: { featureKey: data.featureKey }, create: data, update: { nameAr: data.nameAr, nameEn: data.nameEn } });
  await audit(actorId, "platform.addon_saved", "addon", data.featureKey, data, ip);
}

/* ---------- Product types and attributes ---------- */

export const productTypeSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,29}$/).optional(),
  nameAr: name,
  nameEn: name,
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export async function saveProductType(actorId: string, input: z.input<typeof productTypeSchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = productTypeSchema.parse(input);
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, sortOrder: data.sortOrder };
  let id = data.id;
  if (id) {
    const res = await unscopedDb.productType.updateMany({ where: { id }, data: fields });
    if (res.count === 0) throw new ReferenceError("not_found");
  } else {
    // "other" is the request form's own choice, so it cannot be a type key.
    if (!data.key || data.key === "other") throw new ReferenceError("key_invalid");
    if (await unscopedDb.productType.findUnique({ where: { key: data.key } })) throw new ReferenceError("key_taken");
    id = (await unscopedDb.productType.create({ data: { key: data.key, ...fields } })).id;
  }
  await audit(actorId, data.id ? "platform.product_type_updated" : "platform.product_type_created", "product_type", id, fields, ip);
  return { id };
}

type Option = { value: string; labelAr: string; labelEn?: string };

/**
 * Options from text, one per line: "Arabic label | English label". Existing options keep their
 * value (matched by either label) so products and variants that use them stay correct.
 */
export function parseOptionLines(text: string, existing: Option[]): Option[] {
  const out: Option[] = [];
  const used = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const [ar, en] = line.split("|").map((x) => x.trim());
    if (!ar) continue;
    const prev = existing.find((o) => o.labelAr === ar || (en && o.labelEn === en));
    let value = prev?.value ?? (en ? en.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") : "");
    if (!value || used.has(value)) value = `o${out.length + 1}`;
    while (used.has(value)) value = `${value}_`;
    used.add(value);
    out.push({ value, labelAr: ar.slice(0, 40), ...(en ? { labelEn: en.slice(0, 40) } : {}) });
    if (out.length >= 60) break;
  }
  return out;
}

export const attributeSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  productTypeId: z.string().min(1).max(40),
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,29}$/).optional(),
  labelAr: name,
  labelEn: optionalName,
  kind: z.enum(["text", "number", "select", "multi_select", "color"]),
  options: z.string().max(5000).default(""),
  isVariant: z.boolean(),
  required: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

/** Creates or edits a platform attribute (storeId null) of a product type. */
export async function savePlatformAttribute(actorId: string, input: z.input<typeof attributeSchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = attributeSchema.parse(input);
  if (!(await unscopedDb.productType.findUnique({ where: { id: data.productTypeId }, select: { id: true } }))) throw new ReferenceError("not_found");
  const current = data.id ? await unscopedDb.attributeDefinition.findFirst({ where: { id: data.id, storeId: null, productTypeId: data.productTypeId } }) : null;
  if (data.id && !current) throw new ReferenceError("not_found");
  const choice = data.kind === "select" || data.kind === "multi_select" || data.kind === "color";
  const options = choice ? parseOptionLines(data.options, (current?.options as Option[] | undefined) ?? []) : [];
  if (choice && options.length === 0) throw new ReferenceError("options_required");
  // Only choice attributes can make sizes/colours (variants).
  const fields = { labelAr: data.labelAr, labelEn: data.labelEn, kind: data.kind, options: options as Prisma.InputJsonValue, isVariant: choice && data.kind !== "multi_select" && data.isVariant, required: data.required, sortOrder: data.sortOrder };
  let id = data.id;
  if (current) {
    await unscopedDb.attributeDefinition.update({ where: { id: current.id }, data: fields });
  } else {
    if (!data.key) throw new ReferenceError("key_invalid");
    const clash = await unscopedDb.attributeDefinition.findFirst({ where: { productTypeId: data.productTypeId, key: data.key } });
    if (clash) throw new ReferenceError("key_taken");
    id = (await unscopedDb.attributeDefinition.create({ data: { productTypeId: data.productTypeId, storeId: null, key: data.key, ...fields } })).id;
  }
  await audit(actorId, current ? "platform.attribute_updated" : "platform.attribute_created", "attribute", id!, { ...fields, key: current?.key ?? data.key }, ip);
  return { id: id! };
}

export async function deletePlatformAttribute(actorId: string, id: string, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const res = await unscopedDb.attributeDefinition.deleteMany({ where: { id, storeId: null } });
  if (res.count === 0) throw new ReferenceError("not_found");
  await audit(actorId, "platform.attribute_deleted", "attribute", id, null, ip);
}

export async function getProductTypeAdmin(id: string) {
  return unscopedDb.productType.findUnique({
    where: { id },
    include: { attributes: { where: { storeId: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }, _count: { select: { products: true } } },
  });
}

export async function listProductTypesAdmin() {
  return unscopedDb.productType.findMany({
    orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
    include: { _count: { select: { products: true, attributes: { where: { storeId: null } } } } },
  });
}

/* ---------- Countries, cities, currencies ---------- */

export const countrySchema = z.object({
  id: z.string().min(1).max(40).optional(),
  isoCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  nameAr: name,
  nameEn: name,
  phoneCode: z.string().trim().regex(/^\+?\d{1,4}$/),
  enabled: z.boolean(),
  currencyIds: z.array(z.string().min(1).max(40)).max(20),
});

/** Creates or edits a country and the currencies its stores may use. */
export async function saveCountry(actorId: string, input: z.input<typeof countrySchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = countrySchema.parse(input);
  const currencies = await unscopedDb.currency.findMany({ where: { id: { in: data.currencyIds } }, select: { id: true } });
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, phoneCode: data.phoneCode.replace(/^\+/, ""), enabled: data.enabled, currencies: { set: currencies } };
  let id = data.id;
  if (id) {
    if (!(await unscopedDb.country.findUnique({ where: { id }, select: { id: true } }))) throw new ReferenceError("not_found");
    await unscopedDb.country.update({ where: { id }, data: fields });
  } else {
    if (!data.isoCode) throw new ReferenceError("key_invalid");
    if (await unscopedDb.country.findUnique({ where: { isoCode: data.isoCode } })) throw new ReferenceError("key_taken");
    id = (await unscopedDb.country.create({ data: { isoCode: data.isoCode, ...fields, currencies: { connect: currencies } } })).id;
  }
  await audit(actorId, data.id ? "platform.country_updated" : "platform.country_created", "country", id, { ...data, currencyIds: currencies.map((c) => c.id) }, ip);
  return { id };
}

export const citySchema = z.object({
  id: z.string().min(1).max(40).optional(),
  countryId: z.string().min(1).max(40),
  nameAr: name,
  nameEn: name,
  enabled: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export async function saveCity(actorId: string, input: z.input<typeof citySchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = citySchema.parse(input);
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, enabled: data.enabled, sortOrder: data.sortOrder };
  const clash = await unscopedDb.city.findFirst({ where: { countryId: data.countryId, nameEn: data.nameEn, ...(data.id ? { NOT: { id: data.id } } : {}) } });
  if (clash) throw new ReferenceError("key_taken");
  let id = data.id;
  if (id) {
    const res = await unscopedDb.city.updateMany({ where: { id, countryId: data.countryId }, data: fields });
    if (res.count === 0) throw new ReferenceError("not_found");
  } else {
    if (!(await unscopedDb.country.findUnique({ where: { id: data.countryId }, select: { id: true } }))) throw new ReferenceError("not_found");
    id = (await unscopedDb.city.create({ data: { countryId: data.countryId, ...fields } })).id;
  }
  await audit(actorId, data.id ? "platform.city_updated" : "platform.city_created", "city", id, data, ip);
  return { id };
}

export const currencySchema = z.object({
  id: z.string().min(1).max(40).optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
  nameAr: name,
  nameEn: name,
  symbolAr: z.string().trim().min(1).max(8),
  symbolEn: z.string().trim().min(1).max(8),
  decimals: z.coerce.number().int().min(0).max(3),
  symbolPosition: z.enum(["before", "after"]),
  enabled: z.boolean(),
});

/**
 * Creates or edits a currency. Decimal places cannot change once a store uses the currency:
 * prices are stored in minor units, so a change would multiply or divide every price.
 */
export async function saveCurrency(actorId: string, input: z.input<typeof currencySchema>, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const data = currencySchema.parse(input);
  const fields = { nameAr: data.nameAr, nameEn: data.nameEn, symbolAr: data.symbolAr, symbolEn: data.symbolEn, decimals: data.decimals, symbolPosition: data.symbolPosition, enabled: data.enabled };
  let id = data.id;
  if (id) {
    const current = await unscopedDb.currency.findUnique({ where: { id }, include: { _count: { select: { stores: true } } } });
    if (!current) throw new ReferenceError("not_found");
    if (current.decimals !== data.decimals && current._count.stores > 0) throw new ReferenceError("decimals_locked");
    await unscopedDb.currency.update({ where: { id }, data: fields });
  } else {
    if (!data.code) throw new ReferenceError("key_invalid");
    if (await unscopedDb.currency.findUnique({ where: { code: data.code } })) throw new ReferenceError("key_taken");
    id = (await unscopedDb.currency.create({ data: { code: data.code, ...fields } })).id;
  }
  await audit(actorId, data.id ? "platform.currency_updated" : "platform.currency_created", "currency", id, fields, ip);
  return { id };
}

export async function listLocationsAdmin() {
  const [countries, currencies] = await Promise.all([
    unscopedDb.country.findMany({ orderBy: [{ nameEn: "asc" }], include: { currencies: { select: { id: true, code: true } }, _count: { select: { cities: true, stores: true } } } }),
    unscopedDb.currency.findMany({ orderBy: { code: "asc" }, include: { _count: { select: { stores: true } } } }),
  ]);
  return { countries, currencies };
}

export async function getCountryAdmin(id: string) {
  return unscopedDb.country.findUnique({ where: { id }, include: { cities: { orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] }, currencies: { select: { id: true } } } });
}

/* ---------- Platform settings ---------- */

/** The WhatsApp number shown to owners for support (empty clears it). */
export async function setSupportWhatsapp(actorId: string, value: string, ip?: string | null) {
  await assertPlatformAdmin(actorId);
  const raw = value.trim();
  const phone = raw ? normalizePhone(raw, "SY") : null;
  if (raw && !phone) throw new ReferenceError("phone_invalid");
  await unscopedDb.platformSetting.upsert({ where: { key: "supportWhatsapp" }, create: { key: "supportWhatsapp", value: phone ?? "" }, update: { value: phone ?? "" } });
  await audit(actorId, "platform.setting_updated", "platform_setting", "supportWhatsapp", { value: phone ?? "" }, ip);
}
