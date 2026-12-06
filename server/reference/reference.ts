import "server-only";
import { unscopedDb } from "@/server/db/client";

export type CountryOption = {
  id: string;
  isoCode: string;
  nameAr: string;
  nameEn: string;
  currencies: { id: string; code: string; nameAr: string; nameEn: string }[];
};

export type ProductTypeOption = { key: string; nameAr: string; nameEn: string };

/** Enabled countries (by Arabic name) with their enabled currencies (by code). */
export async function listCountriesWithCurrencies(): Promise<CountryOption[]> {
  return unscopedDb.country.findMany({
    where: { enabled: true },
    orderBy: [{ nameAr: "asc" }, { id: "asc" }],
    select: {
      id: true,
      isoCode: true,
      nameAr: true,
      nameEn: true,
      currencies: {
        where: { enabled: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, nameAr: true, nameEn: true },
      },
    },
  });
}

/** Platform product types in display order; the store request offers these plus "other". */
export async function listProductTypes(): Promise<ProductTypeOption[]> {
  return unscopedDb.productType.findMany({
    orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
    select: { key: true, nameAr: true, nameEn: true },
  });
}

/** Product types with ids, for the product form. */
export async function listProductTypeOptions(): Promise<{ id: string; key: string; nameAr: string; nameEn: string }[]> {
  return unscopedDb.productType.findMany({ orderBy: [{ sortOrder: "asc" }, { key: "asc" }], select: { id: true, key: true, nameAr: true, nameEn: true } });
}
