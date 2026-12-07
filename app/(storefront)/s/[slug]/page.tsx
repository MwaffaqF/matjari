import { CloudOff, Hammer, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { StatusScreen } from "@/components/storefront/status-screen";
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
  const [showBranding, hasInfo, categories, products, settings, locale] = await Promise.all([
    hasFeature(store.id, "remove_matjari_branding").then((v) => !v),
    hasFeature(store.id, "store_info_page"),
    listStorefrontCategories(store.id),
    listStorefrontProducts(store.id, selected || undefined),
    getStoreSettings(store.id),
    getLocale(),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const home = storeUrl(store.slug);
  const chip = (active: boolean) =>
    "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm " +
    (active
      ? "border-transparent bg-[var(--store-brand)] text-[var(--store-on-brand)] dark:bg-[var(--store-brand-dark)] dark:text-[var(--store-on-brand-dark)]"
      : "bg-card");

  return (
    <StoreShell store={store} homeHref={home} infoHref={hasInfo ? `${home}/info` : null} showBranding={showBranding}>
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
                {p.outOfStock ? (
                  <span className="absolute start-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white">{t("soldOut")}</span>
                ) : null}
              </div>
              <h2 className="line-clamp-2 text-sm font-medium">{localized(p.nameAr, p.nameEn, lang)}</h2>
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-bold">{formatMoney(p.priceMinor, settings.currency, lang)}</span>
                {p.compareAtMinor ? (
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
