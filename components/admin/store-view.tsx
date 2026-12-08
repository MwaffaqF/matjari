import { Eye } from "lucide-react";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";

const TABS = ["orders", "products", "offers", "settings"] as const;

/** Frame of the read-only "view as owner" screens: a banner that says so, and tabs. */
export async function StoreView({ store, tab, children }: { store: { id: string; nameAr: string; nameEn: string | null }; tab: (typeof TABS)[number]; children: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations("admin"), getLocale()]);
  const name = localized(store.nameAr, store.nameEn, locale === "en" ? "en" : "ar");
  return (
    <section className="flex flex-col gap-4">
      <div role="note" className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-accent bg-accent/15 p-3 text-sm" data-testid="view-banner">
        <Eye aria-hidden className="size-4" />
        <span className="flex-1">{t("viewBanner", { store: name })}</span>
        <a href={sectionPath("admin", `/stores/${store.id}`)} className="font-medium underline underline-offset-4">
          {t("exitView")}
        </a>
      </div>
      <nav aria-label={t("viewTabs")} className="flex gap-2 overflow-x-auto">
        {TABS.map((key) => (
          <a
            key={key}
            href={sectionPath("admin", `/stores/${store.id}/view/${key}`)}
            aria-current={tab === key ? "page" : undefined}
            className={cn("flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm", tab === key ? "border-transparent bg-primary text-primary-foreground" : "bg-card")}
          >
            {t(`viewTab.${key}`)}
          </a>
        ))}
      </nav>
      {children}
    </section>
  );
}
