import { CloudOff, Hammer } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/logo-mark";
import { PageHeader } from "@/components/page-header";
import { StatusScreen } from "@/components/storefront/status-screen";
import { hasFeature } from "@/server/features/features";
import { localized } from "@/server/lib/localized";
import { getStorefrontStore } from "@/server/stores/lookup";

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const lookup = await getStorefrontStore(slug);
  if (lookup.state !== "active") return {};
  const locale = await getLocale();
  return { title: localized(lookup.store.nameAr, lookup.store.nameEn, locale === "en" ? "en" : "ar") };
}

export default async function StorefrontPage({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const lookup = await getStorefrontStore(slug);
  if (lookup.state === "not_found") notFound();
  const t = await getTranslations("storefront");

  if (lookup.state === "coming_soon") {
    return <StatusScreen icon={<Hammer />} title={t("comingSoonTitle")} body={t("comingSoonBody")} />;
  }
  if (lookup.state === "unavailable") {
    return <StatusScreen icon={<CloudOff />} title={t("unavailableTitle")} body={t("unavailableBody")} />;
  }

  const { store } = lookup;
  const locale = await getLocale();
  const name = localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar");
  const showBranding = !(await hasFeature(store.id, "remove_matjari_branding"));

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader>
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-lg font-bold text-background"
          >
            {Array.from(name)[0]}
          </span>
          <h1 className="truncate">{name}</h1>
        </div>
      </PageHeader>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-10">
        <p className="text-muted-foreground">{t("noProducts")}</p>
      </main>
      {showBranding ? (
        <footer className="flex items-center justify-center gap-2 border-t bg-card px-4 py-4 text-sm text-muted-foreground">
          <LogoMark className="size-5" />
          <span>{t("poweredBy")}</span>
        </footer>
      ) : null}
    </div>
  );
}
