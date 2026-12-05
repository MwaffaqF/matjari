import { ExternalLink } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { requireStoreAccess } from "@/server/auth/guards";
import { env } from "@/server/env";
import { localized } from "@/server/lib/localized";

export default async function DashboardHome() {
  const { store, user } = await requireStoreAccess();
  const [t, locale] = await Promise.all([getTranslations("dashboard"), getLocale()]);
  const host = `${store.slug}.${env.ROOT_DOMAIN}`;
  const scheme = env.NODE_ENV === "production" ? "https" : "http";
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-bold">{localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar")}</h1>
      <p className="text-muted-foreground">{t("welcome", { name: user.name })}</p>
      <Card className="border-transparent bg-primary text-primary-foreground">
        <span className="text-sm text-primary-foreground/85">{t("storeLink")}</span>
        <a
          href={`${scheme}://${host}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-between gap-2 self-start rounded-full bg-accent px-4 font-medium text-accent-foreground hover:bg-accent/85"
        >
          <span dir="ltr">{host}</span>
          <ExternalLink aria-hidden className="size-4" />
        </a>
      </Card>
    </section>
  );
}
