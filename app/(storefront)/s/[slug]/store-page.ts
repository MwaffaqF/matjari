import "server-only";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { hasFeature } from "@/server/features/features";
import { storeUrl } from "@/server/routing/urls";
import { getStoreSettings } from "@/server/stores/settings";
import { getPublicStore } from "@/server/stores/lookup";

/** Shared lookup for the store's inner pages (product, checkout, order): active stores only. */
export async function loadActiveStore(slug: string) {
  const lookup = await getPublicStore(slug);
  if (lookup.state !== "active") notFound();
  const { store } = lookup;
  const [showBranding, hasInfo, settings, locale] = await Promise.all([
    hasFeature(store.id, "remove_matjari_branding").then((v) => !v),
    hasFeature(store.id, "store_info_page"),
    getStoreSettings(store.id),
    getLocale(),
  ]);
  const home = storeUrl(store.slug);
  return {
    store,
    home,
    shell: { store, homeHref: home, infoHref: hasInfo ? `${home}/info` : null, showBranding },
    currency: settings.currency,
    lang: (locale === "en" ? "en" : "ar") as "ar" | "en",
  };
}
