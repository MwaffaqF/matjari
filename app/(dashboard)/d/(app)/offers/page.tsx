import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { OfferStatusBadge } from "@/components/dashboard/offers/offer-status-badge";
import { offerBadgeText } from "@/components/storefront/offer-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { hasFeature } from "@/server/features/features";
import { formatDateTime } from "@/server/lib/datetime";
import { localized } from "@/server/lib/localized";
import { listOffers } from "@/server/offers/offers";
import { sectionPath } from "@/server/routing/urls";
import { getStoreSettings } from "@/server/stores/settings";

export default async function OffersPage({ searchParams }: PageProps<"/d/offers">) {
  const { store } = await requireStoreAccess();
  const sp = await searchParams;
  const [t, locale, enabled] = await Promise.all([getTranslations("offers"), getLocale(), hasFeature(store.id, "offers")]);
  if (!enabled) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
        <p className="rounded-xl border p-4 text-muted-foreground">{t("notInPlan")}</p>
      </section>
    );
  }
  const [offers, settings] = await Promise.all([listOffers(store.id), getStoreSettings(store.id)]);
  const lang = locale === "en" ? "en" : "ar";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
        <a href={sectionPath("dashboard", "/offers/new")} className={buttonVariants()}>
          <Plus aria-hidden />
          {t("newOffer")}
        </a>
      </div>
      {sp.saved ? (
        <p role="status" className="rounded-md border bg-card p-3 text-sm">
          {t("saved")}
        </p>
      ) : null}
      {offers.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <p className="font-medium">{t("emptyTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("emptyBody")}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {offers.map((o) => (
            <li key={o.id}>
              <a href={sectionPath("dashboard", `/offers/${o.id}`)} className="flex flex-col gap-1 rounded-xl border bg-card p-3 hover:bg-muted">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{localized(o.nameAr, o.nameEn, lang)}</span>
                  <span dir="ltr" className="font-bold">{offerBadgeText(o, settings.currency, lang)}</span>
                  <OfferStatusBadge status={o.status} />
                </div>
                <span className="text-sm text-muted-foreground">
                  {o.target === "all_products"
                    ? t("targetsSummary.all")
                    : o.target === "categories"
                      ? t("targetsSummary.categories", { count: o.categoryCount ?? 0 })
                      : t("targetsSummary.products", { count: o.itemCount ?? 0 })}
                  {o.excludedCount > 0 ? ` · ${t("excludedCount", { count: o.excludedCount })}` : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {o.endsAt
                    ? t("dateRange", { from: formatDateTime(o.startsAt, lang), to: formatDateTime(o.endsAt, lang) })
                    : t("dateFrom", { from: formatDateTime(o.startsAt, lang) })}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
