import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { sectionUrl } from "@/server/routing/urls";

export default async function MarketingPage() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-4">
      <header className="flex items-center justify-between gap-2">
        <Wordmark />
        <div className="flex items-center gap-2">
          <a href={sectionUrl("dashboard", "/login")} className="hidden min-h-11 content-center px-2 text-sm font-medium text-link sm:block">
            {t("marketing.login")}
          </a>
          <LocaleSwitch />
          <ThemeToggle />
        </div>
      </header>
      <section className="flex flex-1 flex-col items-start justify-center gap-6">
        <h1 className="text-4xl font-bold leading-snug">{t("common.appName")}</h1>
        <p className="text-lg text-muted-foreground">{t("marketing.pitch")}</p>
        <div className="flex flex-wrap gap-3">
          <a href={sectionUrl("dashboard", "/signup")} className={buttonVariants({ size: "lg" })}>
            {t("marketing.createStore")}
          </a>
          <a href={sectionUrl("dashboard", "/login")} className={buttonVariants({ size: "lg", variant: "outline" })}>
            {t("marketing.login")}
          </a>
        </div>
      </section>
    </main>
  );
}
