import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { DEFAULT_COUNTRY_ISO } from "@/server/lib/phone";
import { listCountriesWithCurrencies } from "@/server/reference/reference";
import { signupAction } from "../actions";
import { sectionPath } from "@/server/routing/urls";

export default async function SignupPage() {
  if (await getCurrentUser("dashboard")) redirect(sectionPath("dashboard", "/"));
  const [t, locale, countries] = await Promise.all([
    getTranslations("auth"),
    getLocale(),
    listCountriesWithCurrencies(),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle>{t("signupTitle")}</CardTitle>
          <CardDescription>{t("signupSubtitle")}</CardDescription>
        </CardHeader>
        <SignupForm
          action={signupAction}
          countries={countries.map((c) => ({ isoCode: c.isoCode, label: localized(c.nameAr, c.nameEn, lang) }))}
          defaultCountry={DEFAULT_COUNTRY_ISO}
          loginHref={sectionPath("dashboard", "/login")}
        />
      </Card>
    </AuthShell>
  );
}
