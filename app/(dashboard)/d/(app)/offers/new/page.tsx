import { getLocale, getTranslations } from "next-intl/server";
import { OfferForm } from "@/components/dashboard/offers/offer-form";
import { requireStoreAccess } from "@/server/auth/guards";
import { toLocalInput } from "@/server/lib/datetime";
import { getOfferFormData } from "@/server/offers/offers";
import { sectionPath } from "@/server/routing/urls";

export default async function NewOfferPage() {
  const { store } = await requireStoreAccess();
  const [t, locale, data] = await Promise.all([getTranslations("offers"), getLocale(), getOfferFormData(store.id)]);
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/offers")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToOffers")}
      </a>
      <h1 className="font-heading text-2xl font-bold">{t("newOffer")}</h1>
      <OfferForm
        values={{ nameAr: "", nameEn: "", type: "percentage", value: "", target: "all_products", categoryIds: [], productIds: [], startsAt: toLocalInput(new Date()), endsAt: "", occasionAr: "", occasionEn: "", bannerUrl: null, showBanner: true }}
        products={data.products}
        categories={data.categories}
        currency={{ decimals: data.currency.decimals, symbolAr: data.currency.symbolAr, symbolEn: data.currency.symbolEn, symbolPosition: data.currency.symbolPosition }}
        lang={locale === "en" ? "en" : "ar"}
        listHref={sectionPath("dashboard", "/offers")}
      />
    </section>
  );
}
