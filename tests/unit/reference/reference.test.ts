import { beforeEach, describe, expect, it } from "vitest";
import { seed } from "@/prisma/seed";
import { unscopedDb } from "@/server/db/client";
import { listCountriesWithCurrencies, listProductTypes } from "@/server/reference/reference";
import { truncateAll } from "../../setup/db";

beforeEach(async () => {
  await truncateAll();
  await seed(unscopedDb);
});

describe("listCountriesWithCurrencies", () => {
  it("returns enabled countries with their enabled currencies", async () => {
    const countries = await listCountriesWithCurrencies();
    expect(countries.map((c) => c.isoCode)).toEqual(["SY"]);
    expect(countries[0].currencies.map((c) => c.code)).toEqual(["SYP", "USD"]);
    expect(countries[0]).toMatchObject({ nameAr: "سوريا", nameEn: "Syria" });
  });

  it("leaves out disabled countries and disabled currencies", async () => {
    await unscopedDb.currency.update({ where: { code: "USD" }, data: { enabled: false } });
    expect((await listCountriesWithCurrencies())[0].currencies.map((c) => c.code)).toEqual(["SYP"]);
    await unscopedDb.country.update({ where: { isoCode: "SY" }, data: { enabled: false } });
    expect(await listCountriesWithCurrencies()).toEqual([]);
  });
});

describe("listProductTypes", () => {
  it("returns product types in sort order with both names", async () => {
    const types = await listProductTypes();
    expect(types[0]).toEqual({ key: "shoes", nameAr: "أحذية", nameEn: "Shoes" });
    expect(types.map((t) => t.key)).toEqual([
      "shoes", "clothing", "electronics", "food", "cosmetics", "accessories", "general",
    ]);
  });
});
