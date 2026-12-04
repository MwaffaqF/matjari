import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { LOCALE_COOKIE, isLocale, type Locale } from "@/i18n/request";

export async function setLocale(locale: Locale) {
  "use server";
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function LocaleSwitch() {
  const locale = await getLocale();
  const t = await getTranslations("common");
  const next: Locale = locale === "ar" ? "en" : "ar";
  return (
    <form action={setLocale.bind(null, next)}>
      <Button type="submit" variant="outline" lang={next}>
        {t("switchLanguageTo")}
      </Button>
    </form>
  );
}
