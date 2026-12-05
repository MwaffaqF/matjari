import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { env } from "@/server/env";

export default async function MarketingPage() {
  const t = await getTranslations();
  const scheme = env.NODE_ENV === "production" ? "https" : "http";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-4">
      <header className="flex items-center justify-between gap-2">
        <Wordmark />
        <div className="flex items-center gap-2">
          <LocaleSwitch />
          <ThemeToggle />
        </div>
      </header>
      <section className="flex flex-1 flex-col items-start justify-center gap-6">
        <h1 className="text-4xl font-bold leading-snug">{t("common.appName")}</h1>
        <p className="text-lg text-muted-foreground">{t("marketing.pitch")}</p>
        <a href={`${scheme}://my.${env.ROOT_DOMAIN}/signup`} className={buttonVariants({ size: "lg" })}>
          {t("marketing.createStore")}
        </a>
      </section>
    </main>
  );
}
