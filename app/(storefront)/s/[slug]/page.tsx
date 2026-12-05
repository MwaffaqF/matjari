import { CloudOff, Hammer } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { StatusScreen } from "@/components/storefront/status-screen";
import { StoreShell } from "@/components/storefront/store-shell";
import { hasFeature } from "@/server/features/features";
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

export default async function StorefrontPage({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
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
  const [showBranding, hasInfo] = await Promise.all([
    hasFeature(store.id, "remove_matjari_branding").then((v) => !v),
    hasFeature(store.id, "store_info_page"),
  ]);
  const home = storeUrl(store.slug);

  return (
    <StoreShell store={store} homeHref={home} infoHref={hasInfo ? `${home}/info` : null} showBranding={showBranding}>
      <div className="flex flex-1 items-center justify-center py-10">
        <p className="text-muted-foreground">{t("noProducts")}</p>
      </div>
    </StoreShell>
  );
}
