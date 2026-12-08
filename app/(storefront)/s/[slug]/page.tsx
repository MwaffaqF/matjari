import { CloudOff, Hammer, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { OfferBadge, offerBadgeText } from "@/components/storefront/offer-badge";
import { StatusScreen } from "@/components/storefront/status-screen";
import { applyOffer } from "@/lib/offer-math";
import { formatDateTime } from "@/server/lib/datetime";
import { listOfferBanners } from "@/server/offers/pricing";
import { StoreShell } from "@/components/storefront/store-shell";
import { listStorefrontCategories, listStorefrontProducts } from "@/server/catalog/products";
import { hasFeature } from "@/server/features/features";
import { formatMoney } from "@/server/lib/money";
import { getStoreSettings } from "@/server/stores/settings";
import { localized } from "@/server/lib/localized";
import { storeUrl } from "@/server/routing/urls";
import { getPublicStore } from "@/server/stores/lookup";

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const lookup = await getPublicStore(slug);
  if (lookup.state !== "active") return {};
  const locale = await getLocale();
  return { title: localized(lookup.store.nameAr, lookup.store.nameEn, locale === "en" ? "en" : "ar") };
}

export default async function StorefrontPage({ params, searchParams }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const selected = typeof sp.c === "string" ? sp.c : "";
  const lookup = await getPublicStore(slug);
  if (lookup.state === "not_found") notFound();
  const t = await getTranslations("storefront");

  if (lookup.state === "coming_soon") {
    return <StatusScreen icon={<Hammer />} title={t("comingSoonTitle")} body={t("comingSoonBody")} />;
  }
  if (lookup.state === "unavailable") {
    return <StatusScreen icon={<CloudOff />} title={t("unavailableTitle")} body={t("unavailableBody")} />;
  }

  const { store } = lookup;
  const [showBranding, hasInfo, categories, products, settings, locale, banners] = await Promise.all([
    hasFeature(store.id, "remove_matjari_branding").then((v) => !v),
    hasFeature(store.id, "store_info_page"),
    listStorefrontCategories(store.id),
    listStorefrontProducts(store.id, selected || undefined),
    getStoreSettings(store.id),
    getLocale(),
    listOfferBanners(store.id),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const home = storeUrl(store.slug);
  const chip = (active: boolean) =>
    "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm " +
    (active
      ? "border-transparent bg-[var(--store-accent)] text-[var(--store-on-accent)] dark:bg-[var(--store-accent-dark)] dark:text-[var(--store-on-accent-dark)]"
      : "bg-card");

  return (
    <StoreShell store={store} homeHref={home} infoHref={hasInfo ? `${home}/info` : null} showBranding={showBranding}>
      {banners.length > 0 ? (
        <section aria-label={t("offers")} className="-mx-4 mb-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
          {banners.map((b) => (
            <div key={b.id} className="relative flex min-h-28 w-[85%] max-w-md shrink-0 snap-start flex-col justify-end overflow-hidden rounded-xl bg-[var(--store-accent)] text-[var(--store-on-accent)] dark:bg-[var(--store-accent-dark)] dark:text-[var(--store-on-accent-dark)] p-4" data-testid="offer-banner">
              {b.bannerUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- store image on the storage host */}
                  <img src={b.bannerUrl} alt="" className="absolute inset-0 size-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                </>
              ) : null}
              <div className={`relative flex flex-col gap-1 ${b.bannerUrl ? "text-white" : ""}`}>
                {b.occasionAr ? <span className="text-sm font-medium">{localized(b.occasionAr, b.occasionEn, lang)}</span> : null}
                <span className="font-heading text-xl font-bold">
                  {localized(b.nameAr, b.nameEn, lang)} <span dir="ltr">{offerBadgeText(b, settings.currency, lang)}</span>
                </span>
                {b.endsAt ? <span className="text-xs opacity-90">{t("offerEnds", { date: formatDateTime(b.endsAt, lang) })}</span> : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {categories.length > 0 ? (
        <nav aria-label={t("categoriesNav")} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <a href={home} className={chip(!selected)} aria-current={!selected ? "page" : undefined}>
            {t("allProducts")}
          </a>
          {categories.map((c) => (
            <a key={c.id} href={`${home}?c=${c.id}`} className={chip(selected === c.id)} aria-current={selected === c.id ? "page" : undefined}>
              {localized(c.nameAr, c.nameEn, lang)}
            </a>
          ))}
        </nav>
      ) : null}
      {products.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-10">
          <p className="text-muted-foreground">{t("noProducts")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <li key={p.id}>
              <a href={`${home}/p/${p.id}`} className="flex h-full flex-col gap-2 rounded-xl border bg-card p-2">
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted">
                {p.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
                  <img src={p.coverUrl} alt="" className="size-full object-cover" loading="lazy" />
                ) : (
                  <ImageIcon aria-hidden className="size-8 text-muted-foreground" />
                )}
                {p.offer && !p.outOfStock ? <OfferBadge text={offerBadgeText(p.offer, settings.currency, lang)} className="absolute end-2 top-2" /> : null}
                {p.outOfStock ? (
                  <span className="absolute start-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white">{t("soldOut")}</span>
                ) : null}
              </div>
              <h2 className="line-clamp-2 text-sm font-medium">{localized(p.nameAr, p.nameEn, lang)}</h2>
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-bold">{formatMoney(applyOffer(p.priceMinor, p.offer), settings.currency, lang)}</span>
                {p.offer ? (
                  <s className="text-xs text-muted-foreground">{formatMoney(p.priceMinor, settings.currency, lang)}</s>
                ) : p.compareAtMinor ? (
                  <s className="text-xs text-muted-foreground">{formatMoney(p.compareAtMinor, settings.currency, lang)}</s>
                ) : null}
              </p>
              </a>
            </li>
          ))}
        </ul>
      )}
    </StoreShell>
  );
}
