import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { OfferForm } from "@/components/dashboard/offers/offer-form";
import { OfferStatusBadge } from "@/components/dashboard/offers/offer-status-badge";
import { Button } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { toLocalInput } from "@/server/lib/datetime";
import { formatMoney } from "@/server/lib/money";
import { getOffer, getOfferFormData } from "@/server/offers/offers";
import { sectionPath } from "@/server/routing/urls";
import { deleteOfferAction, setOfferActiveAction } from "../actions";

export default async function EditOfferPage({ params }: PageProps<"/d/offers/[id]">) {
  const { store } = await requireStoreAccess();
  const { id } = await params;
  const offer = await getOffer(store.id, id);
  if (!offer) notFound();
  const [t, locale, data] = await Promise.all([getTranslations("offers"), getLocale(), getOfferFormData(store.id)]);
  const currency = data.currency;
  const value =
    offer.type === "percentage"
      ? String(offer.percentOff)
      : formatMoney(offer.amountOffMinor ?? 0, { ...currency, symbolAr: "", symbolEn: "" }, "en").trim();

  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/offers")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToOffers")}
      </a>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-bold">{t("editOffer")}</h1>
        <OfferStatusBadge status={offer.status} />
      </div>
      {offer.status !== "ended" ? (
        <div className="flex flex-wrap gap-2">
          <ActionForm action={setOfferActiveAction} fields={{ id: offer.id, active: offer.active ? "0" : "1" }}>
            <Button type="submit" variant="outline">
              {offer.active ? t("pause") : t("resume")}
            </Button>
          </ActionForm>
        </div>
      ) : null}
      <OfferForm
        values={{
          id: offer.id,
          nameAr: offer.nameAr,
          nameEn: offer.nameEn ?? "",
          type: offer.type,
          value,
          target: offer.target,
          categoryIds: offer.targets.flatMap((x) => (x.categoryId ? [x.categoryId] : [])),
          productIds: offer.targets.flatMap((x) => (x.productId && !x.excluded ? [x.productId] : [])),
          startsAt: toLocalInput(offer.startsAt),
          endsAt: offer.endsAt ? toLocalInput(offer.endsAt) : "",
          occasionAr: offer.occasionAr ?? "",
          occasionEn: offer.occasionEn ?? "",
          bannerUrl: offer.bannerUrl,
          showBanner: offer.showBanner,
        }}
        products={data.products}
        categories={data.categories}
        currency={{ decimals: currency.decimals, symbolAr: currency.symbolAr, symbolEn: currency.symbolEn, symbolPosition: currency.symbolPosition }}
        lang={locale === "en" ? "en" : "ar"}
        listHref={sectionPath("dashboard", "/offers")}
      />
      <ActionForm action={deleteOfferAction} fields={{ id: offer.id }} confirmMessage={t("deleteConfirm")} className="border-t pt-4">
        <Button type="submit" variant="ghost" className="text-destructive">
          {t("delete")}
        </Button>
      </ActionForm>
    </section>
  );
}
