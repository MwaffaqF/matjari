import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  deletePlatformAttribute,
  parseOptionLines,
  saveAddOn,
  saveCity,
  saveCountry,
  saveCurrency,
  savePlan,
  savePlatformAttribute,
  saveProductType,
  setSupportWhatsapp,
} from "@/server/admin/reference";
import { unscopedDb } from "@/server/db/client";
import { getSupportWhatsappUrl } from "@/server/settings/settings";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

let adminId: string;
let supportId: string;
const tag = () => randomUUID().slice(0, 6).replace(/[^a-z0-9]/g, "a");

beforeEach(async () => {
  await truncateAll();
  await makeStores(1); // seeds reference data
  adminId = (await unscopedDb.user.create({ data: { name: "A", email: `a-${tag()}@x.test`, passwordHash: "x", platformRole: "admin" } })).id;
  supportId = (await unscopedDb.user.create({ data: { name: "S", email: `s-${tag()}@x.test`, passwordHash: "x", platformRole: "support" } })).id;
});

describe("option lines", () => {
  it("keep existing values, slug new ones from English, and number the rest", () => {
    const existing = [{ value: "black", labelAr: "أسود", labelEn: "Black" }];
    expect(parseOptionLines("أسود فاحم | Black\nأحمر | Dark Red\nذهبي\n\n", existing)).toEqual([
      { value: "black", labelAr: "أسود فاحم", labelEn: "Black" },
      { value: "dark_red", labelAr: "أحمر", labelEn: "Dark Red" },
      { value: "o3", labelAr: "ذهبي" },
    ]);
  });
});

describe("plans and add-ons", () => {
  it("keeps exactly one default plan", async () => {
    const original = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });
    const { id } = await savePlan(adminId, { key: `pro-${tag()}`, nameAr: "احترافي", nameEn: "Pro", features: ["offers", "remove_matjari_branding"], staffLimit: 3, isDefault: true });
    try {
      expect(await unscopedDb.plan.count({ where: { isDefault: true } })).toBe(1);
      expect((await unscopedDb.plan.findUniqueOrThrow({ where: { id } })).isDefault).toBe(true);
      await expect(savePlan(adminId, { id, nameAr: "احترافي", nameEn: "Pro", features: [], staffLimit: 3, isDefault: false })).rejects.toMatchObject({ code: "default_required" });
    } finally {
      await savePlan(adminId, { id: original.id, nameAr: original.nameAr, nameEn: original.nameEn, features: original.features as never, staffLimit: original.staffLimit, isDefault: true });
    }
    expect((await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } })).id).toBe(original.id);
    await expect(savePlan(adminId, { key: original.key, nameAr: "x", nameEn: "x", features: [], staffLimit: 1, isDefault: false })).rejects.toMatchObject({ code: "key_taken" });
  });

  it("names add-ons; support cannot change anything", async () => {
    await saveAddOn(adminId, { featureKey: "advanced_analytics", nameAr: "تحليلات", nameEn: "Analytics" });
    expect((await unscopedDb.addOn.findUniqueOrThrow({ where: { featureKey: "advanced_analytics" } })).nameEn).toBe("Analytics");
    await expect(saveAddOn(supportId, { featureKey: "offers", nameAr: "x", nameEn: "x" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(saveCity(supportId, { countryId: "x", nameAr: "x", nameEn: "x", enabled: true })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("product types and attributes", () => {
  it("creates a type and fields; editing keeps option values; only choice fields make variants", async () => {
    await expect(saveProductType(adminId, { key: "other", nameAr: "x", nameEn: "x" })).rejects.toMatchObject({ code: "key_invalid" });
    const { id: typeId } = await saveProductType(adminId, { key: `perfume_${tag()}`, nameAr: "عطور", nameEn: "Perfume" });
    const { id } = await savePlatformAttribute(adminId, { productTypeId: typeId, key: "size_ml", labelAr: "الحجم", kind: "select", options: "50 مل | 50 ml\n100 مل | 100 ml", isVariant: true, required: false });
    await savePlatformAttribute(adminId, { id, productTypeId: typeId, labelAr: "الحجم", kind: "select", options: "خمسون مل | 50 ml\n100 مل | 100 ml\n200 مل | 200 ml", isVariant: true, required: true });
    const attr = await unscopedDb.attributeDefinition.findUniqueOrThrow({ where: { id } });
    expect(attr.options).toEqual([
      { value: "50_ml", labelAr: "خمسون مل", labelEn: "50 ml" },
      { value: "100_ml", labelAr: "100 مل", labelEn: "100 ml" },
      { value: "200_ml", labelAr: "200 مل", labelEn: "200 ml" },
    ]);
    expect(attr).toMatchObject({ isVariant: true, required: true, storeId: null });
    const text = await savePlatformAttribute(adminId, { productTypeId: typeId, key: "notes", labelAr: "ملاحظات", kind: "text", isVariant: true, required: false });
    expect((await unscopedDb.attributeDefinition.findUniqueOrThrow({ where: { id: text.id } })).isVariant).toBe(false);
    await expect(savePlatformAttribute(adminId, { productTypeId: typeId, key: "size_ml", labelAr: "x", kind: "text", isVariant: false, required: false })).rejects.toMatchObject({ code: "key_taken" });
    await expect(savePlatformAttribute(adminId, { productTypeId: typeId, key: "colour", labelAr: "x", kind: "select", options: "", isVariant: false, required: false })).rejects.toMatchObject({ code: "options_required" });
    await deletePlatformAttribute(adminId, text.id);
    expect(await unscopedDb.attributeDefinition.count({ where: { productTypeId: typeId } })).toBe(1);
  });
});

describe("locations and currencies", () => {
  it("creates a country with currencies and cities; city names are unique per country", async () => {
    const usd = await unscopedDb.currency.findUniqueOrThrow({ where: { code: "USD" } });
    const iso = `Q${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`;
    const { id } = await saveCountry(adminId, { isoCode: iso.toLowerCase(), nameAr: "دولة", nameEn: `Country ${iso}`, phoneCode: "+999", enabled: true, currencyIds: [usd.id] });
    const country = await unscopedDb.country.findUniqueOrThrow({ where: { id }, include: { currencies: true } });
    expect(country).toMatchObject({ isoCode: iso, phoneCode: "999" });
    expect(country.currencies.map((c) => c.code)).toEqual(["USD"]);
    await saveCity(adminId, { countryId: id, nameAr: "مدينة", nameEn: "City", enabled: true });
    await expect(saveCity(adminId, { countryId: id, nameAr: "أخرى", nameEn: "City", enabled: true })).rejects.toMatchObject({ code: "key_taken" });
  });

  it("locks decimal places once stores use a currency", async () => {
    const syp = await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } });
    const base = { id: syp.id, nameAr: syp.nameAr, nameEn: syp.nameEn, symbolAr: syp.symbolAr, symbolEn: syp.symbolEn, symbolPosition: syp.symbolPosition, enabled: true };
    await expect(saveCurrency(adminId, { ...base, decimals: 2 })).rejects.toMatchObject({ code: "decimals_locked" });
    await saveCurrency(adminId, { ...base, decimals: syp.decimals });
    const code = `Z${tag().slice(0, 2).toUpperCase().replace(/[^A-Z]/g, "Q")}`;
    const { id } = await saveCurrency(adminId, { code, nameAr: "عملة", nameEn: "Coin", symbolAr: "ع", symbolEn: "C", decimals: 2, symbolPosition: "before", enabled: true });
    await saveCurrency(adminId, { id, nameAr: "عملة", nameEn: "Coin", symbolAr: "ع", symbolEn: "C", decimals: 3, symbolPosition: "before", enabled: false });
    expect((await unscopedDb.currency.findUniqueOrThrow({ where: { id } })).decimals).toBe(3);
  });

  it("sets the support WhatsApp number", async () => {
    await expect(setSupportWhatsapp(adminId, "12")).rejects.toMatchObject({ code: "phone_invalid" });
    await setSupportWhatsapp(adminId, "0933 111 222");
    expect(await getSupportWhatsappUrl()).toBe("https://wa.me/963933111222");
    await setSupportWhatsapp(adminId, "");
    expect(await getSupportWhatsappUrl()).toBeNull();
  });
});
