import { MapPin, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SocialIcon } from "@/components/storefront/social-icon";
import { StoreShell } from "@/components/storefront/store-shell";
import { buttonVariants } from "@/components/ui/button";
import { hasFeature } from "@/server/features/features";
import { localized } from "@/server/lib/localized";
import { SOCIAL_NETWORKS } from "@/server/lib/social";
import { whatsappUrl } from "@/server/lib/whatsapp";
import { storeUrl } from "@/server/routing/urls";
import { getPublicStore } from "@/server/stores/lookup";

export async function generateMetadata({ params }: PageProps<"/s/[slug]/info">): Promise<Metadata> {
  const { slug } = await params;
  const lookup = await getPublicStore(slug);
  if (lookup.state !== "active") return {};
  const [t, locale] = await Promise.all([getTranslations("storefront"), getLocale()]);
  return { title: `${t("about")} · ${localized(lookup.store.nameAr, lookup.store.nameEn, locale === "en" ? "en" : "ar")}` };
}

export default async function StoreInfoPage({ params }: PageProps<"/s/[slug]/info">) {
  const { slug } = await params;
  const lookup = await getPublicStore(slug);
  if (lookup.state !== "active") notFound();
  const { store } = lookup;
  if (!(await hasFeature(store.id, "store_info_page"))) notFound();

  const [t, tn, locale] = await Promise.all([getTranslations("storefront"), getTranslations("settings.networks"), getLocale()]);
  const lang = locale === "en" ? "en" : "ar";
  const name = localized(store.nameAr, store.nameEn, lang);
  const description = store.descriptionAr ? localized(store.descriptionAr, store.descriptionEn, lang) : null;
  const address = store.addressAr ? localized(store.addressAr, store.addressEn, lang) : null;
  const wa = whatsappUrl(store.whatsappNumber);
  const waHref = wa ? `${wa}?text=${encodeURIComponent(t("whatsappGreeting", { store: name }))}` : null;
  const socials = SOCIAL_NETWORKS.filter((n) => store.socialLinks[n]);
  const showBranding = !(await hasFeature(store.id, "remove_matjari_branding"));
  const home = storeUrl(store.slug);

  return (
    <StoreShell store={store} homeHref={home} infoHref={null} showBranding={showBranding}>
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-xl font-bold">{t("about")}</h2>
          {description ? <p className="whitespace-pre-line leading-relaxed">{description}</p> : null}
        </section>

        {waHref || store.contactPhone ? (
          <section className="flex flex-col gap-3">
            <h2 className="font-heading text-lg font-bold">{t("contactUs")}</h2>
            <div className="flex flex-wrap gap-2">
              {waHref ? (
                <a href={waHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: "lg" })}>
                  <MessageCircle aria-hidden />
                  {t("whatsapp")}
                </a>
              ) : null}
              {store.contactPhone ? (
                <a href={`tel:${store.contactPhone}`} className={buttonVariants({ size: "lg", variant: "outline" })}>
                  <Phone aria-hidden />
                  {t("call")}
                </a>
              ) : null}
            </div>
          </section>
        ) : null}

        {store.services.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-bold">{t("services")}</h2>
            <ul className="flex flex-wrap gap-2">
              {store.services.map((s, i) => (
                <li key={i} className="rounded-full border bg-card px-3 py-1.5 text-sm">
                  {localized(s.ar, s.en, lang)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {address || store.mapUrl ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-bold">{t("address")}</h2>
            {address ? <p>{address}</p> : null}
            {store.mapUrl ? (
              <a href={store.mapUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 self-start font-medium underline underline-offset-4">
                <MapPin aria-hidden className="size-4" />
                {t("openMap")}
              </a>
            ) : null}
          </section>
        ) : null}

        {socials.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-bold">{t("followUs")}</h2>
            <ul className="flex flex-wrap gap-2">
              {socials.map((n) => (
                <li key={n}>
                  <a
                    href={store.socialLinks[n]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={tn(n)}
                    className="flex size-11 items-center justify-center rounded-full border bg-card hover:bg-muted"
                  >
                    <SocialIcon network={n} />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <a href={home} className="min-h-11 content-center self-start font-medium underline underline-offset-4">
          {t("backToStore")}
        </a>
      </div>
    </StoreShell>
  );
}
