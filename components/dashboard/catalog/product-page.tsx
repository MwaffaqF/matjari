import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { listCategories } from "@/server/catalog/categories";
import { localized } from "@/server/lib/localized";
import { listProductTypeOptions } from "@/server/reference/reference";
import { sectionPath } from "@/server/routing/urls";
import { getStoreSettings } from "@/server/stores/settings";
import { saveProductAction } from "@/app/(dashboard)/d/(app)/products/actions";
import { ProductForm, type ProductFormValues } from "./product-form";

/** Shared server part of the new / edit product pages (callers guard first). */
export async function ProductPage({ storeId, values, title, extra }: { storeId: string; values: Omit<ProductFormValues, "productTypeId"> & { productTypeId?: string }; title: string; extra?: React.ReactNode }) {
  const [t, locale, settings, types, categories] = await Promise.all([
    getTranslations("catalog"),
    getLocale(),
    getStoreSettings(storeId),
    listProductTypeOptions(),
    listCategories(storeId),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const Chevron = lang === "ar" ? ChevronRight : ChevronLeft;
  const defaultType = types.find((ty) => ty.key === settings.businessType) ?? types.find((ty) => ty.key === "general") ?? types[0];
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/products")} className="flex min-h-11 items-center gap-1 self-start text-sm font-medium text-link">
        <Chevron aria-hidden className="size-4" />
        {t("backToProducts")}
      </a>
      <h1 className="font-heading text-2xl font-bold">{title}</h1>
      <ProductForm
        action={saveProductAction}
        values={{ ...values, productTypeId: values.productTypeId ?? defaultType.id }}
        types={types.map((ty) => ({ id: ty.id, name: lang === "ar" ? ty.nameAr : ty.nameEn }))}
        categories={categories.flatMap((c) => [
          { id: c.id, name: localized(c.nameAr, c.nameEn, lang), child: false },
          ...c.children.map((ch) => ({ id: ch.id, name: localized(ch.nameAr, ch.nameEn, lang), child: true })),
        ])}
        currencySymbol={lang === "ar" ? settings.currency.symbolAr : settings.currency.symbolEn}
      />
      {extra}
    </section>
  );
}
