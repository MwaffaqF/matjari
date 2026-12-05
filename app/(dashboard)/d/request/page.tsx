import { CircleAlert, Clock, MessageCircle } from "lucide-react";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { StoreRequestForm, type StoreRequestValues } from "@/components/dashboard/store-request-form";
import { LogoutButton } from "@/components/logout-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { DEFAULT_COUNTRY_ISO } from "@/server/lib/phone";
import { listCountriesWithCurrencies, listProductTypes } from "@/server/reference/reference";
import { getSupportWhatsappUrl } from "@/server/settings/settings";
import { getOwnedStore } from "@/server/stores/owner";
import { checkSlugAction, submitStoreRequestAction } from "../actions";
import { sectionPath, storeDisplayHost, storeDisplayTemplate } from "@/server/routing/urls";

export default async function RequestPage() {
  const user = await requireUser("dashboard");
  const store = await getOwnedStore(user.id);
  if (store?.status === "active") redirect(sectionPath("dashboard", "/"));

  const [t, locale, countries, productTypes, whatsapp] = await Promise.all([
    getTranslations("request"),
    getLocale(),
    listCountriesWithCurrencies(),
    listProductTypes(),
    getSupportWhatsappUrl(),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const countryOptions = countries.map((c) => ({
    id: c.id,
    label: localized(c.nameAr, c.nameEn, lang),
    currencies: c.currencies.map((cur) => ({ id: cur.id, label: `${localized(cur.nameAr, cur.nameEn, lang)} (${cur.code})` })),
  }));
  const businessTypes = [
    ...productTypes.map((p) => ({ value: p.key, label: localized(p.nameAr, p.nameEn, lang) })),
    { value: "other", label: t("businessOther") },
  ];

  const support = whatsapp ? (
    <p className="flex items-center gap-2 text-sm">
      <MessageCircle aria-hidden className="size-4" />
      <span className="text-muted-foreground">{t("supportPrompt")}</span>
      <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="font-medium text-link underline underline-offset-4">
        {t("supportLink")}
      </a>
    </p>
  ) : null;

  if (store?.status === "pending" || store?.status === "suspended") {
    const country = countries.find((c) => c.id === store.countryId);
    const currency = country?.currencies.find((c) => c.id === store.currencyId);
    const type = businessTypes.find((b) => b.value === store.businessType);
    const details: [string, string | null | undefined, boolean?][] = [
      [t("nameAr"), store.nameAr],
      [t("nameEn"), store.nameEn],
      [t("slug"), storeDisplayHost(store.slug), true],
      [t("country"), country ? localized(country.nameAr, country.nameEn, lang) : null],
      [t("currency"), currency ? `${localized(currency.nameAr, currency.nameEn, lang)} (${currency.code})` : null],
      [t("businessType"), type?.label ?? store.businessType],
      [t("note"), store.requestNote],
    ];
    const pending = store.status === "pending";
    return (
      <AuthShell>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {pending ? <Clock aria-hidden className="size-5" /> : <CircleAlert aria-hidden className="size-5" />}
              {pending ? t("pendingTitle") : t("suspendedTitle")}
            </CardTitle>
            <CardDescription>{pending ? t("pendingBody") : t("suspendedBody")}</CardDescription>
          </CardHeader>
          {pending ? (
            <CardContent>
              <h3 className="font-bold">{t("detailsTitle")}</h3>
              <dl className="flex flex-col gap-3">
                {details
                  .filter(([, value]) => value)
                  .map(([label, value, ltr]) => (
                    <div key={label} className="flex flex-col gap-0.5">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="break-words font-medium">{ltr ? <span dir="ltr">{value}</span> : value}</dd>
                    </div>
                  ))}
              </dl>
            </CardContent>
          ) : null}
          {support}
        </Card>
        <LogoutButton section="dashboard" />
      </AuthShell>
    );
  }

  const syria = countries.find((c) => c.isoCode === DEFAULT_COUNTRY_ISO) ?? countries[0];
  const defaults: StoreRequestValues = store
    ? {
        nameAr: store.nameAr,
        nameEn: store.nameEn ?? "",
        slug: store.slug,
        countryId: store.countryId,
        currencyId: store.currencyId,
        businessType: store.businessType,
        requestNote: store.requestNote ?? "",
      }
    : {
        nameAr: "",
        nameEn: "",
        slug: "",
        countryId: syria?.id ?? "",
        currencyId: syria?.currencies[0]?.id ?? "",
        businessType: businessTypes[0].value,
        requestNote: "",
      };

  return (
    <AuthShell>
      {store?.status === "rejected" ? (
        <Card role="status" className="border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <CircleAlert aria-hidden className="size-5" />
              {t("rejectedTitle")}
            </CardTitle>
          </CardHeader>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">{t("rejectedReason")}</span>
            <p className="whitespace-pre-line font-medium">{store.rejectionReason}</p>
          </div>
          <p className="text-sm text-muted-foreground">{t("rejectedHelp")}</p>
          {support}
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("intro")}</CardDescription>
        </CardHeader>
        <StoreRequestForm
          action={submitStoreRequestAction}
          checkSlug={checkSlugAction}
          countries={countryOptions}
          businessTypes={businessTypes}
          slugDisplay={storeDisplayTemplate()}
          defaults={defaults}
          resubmit={store?.status === "rejected"}
        />
      </Card>
      <LogoutButton section="dashboard" />
    </AuthShell>
  );
}
