import { getTranslations } from "next-intl/server";
import { CheckField, TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listLocationsAdmin } from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { saveCountryAction } from "../actions";

export default async function LocationsPage() {
  await requirePlatformRole("admin");
  const [t, { countries, currencies }] = await Promise.all([getTranslations("admin"), listLocationsAdmin()]);
  const form = (c?: (typeof countries)[number]) => {
    const k = c?.id ?? "new";
    return (
      <ActionForm action={saveCountryAction} fields={c ? { id: c.id } : {}} successMessage={t("savedShort")} className="flex flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-4">
          {!c ? <TextField id={`${k}-iso`} name="isoCode" label={t("isoCode")} dir="ltr" required /> : null}
          <TextField id={`${k}-ar`} name="nameAr" label={t("nameArLabel")} defaultValue={c?.nameAr} required />
          <TextField id={`${k}-en`} name="nameEn" label={t("nameEnLabel")} defaultValue={c?.nameEn} dir="ltr" required />
          <TextField id={`${k}-phone`} name="phoneCode" label={t("phoneCode")} defaultValue={c?.phoneCode} dir="ltr" required />
        </div>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-xs text-muted-foreground">{t("allowedCurrencies")}</legend>
          {currencies.map((cur) => (
            <CheckField key={cur.id} name="currencyIds" value={cur.id} label={cur.code} defaultChecked={c?.currencies.some((x) => x.id === cur.id)} />
          ))}
        </fieldset>
        <CheckField name="enabled" label={t("enabledLabel")} defaultChecked={c?.enabled ?? true} />
        <Button type="submit" variant="outline" size="sm" className="self-start">
          {c ? t("save") : t("add")}
        </Button>
      </ActionForm>
    );
  };
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/settings")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToSettings")}
      </a>
      <h1 className="text-2xl font-bold">{t("settingsSections.locations.title")}</h1>
      {countries.map((c) => (
        <Card key={c.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">{c.nameAr}</h2>
            <span className="font-mono text-xs text-muted-foreground" dir="ltr">{c.isoCode}</span>
            <a href={sectionPath("admin", `/settings/locations/${c.id}`)} className="text-sm text-link underline underline-offset-4">
              {t("citiesLink", { count: c._count.cities })}
            </a>
            <span className="text-xs text-muted-foreground">{t("storesCount", { count: c._count.stores })}</span>
          </div>
          {form(c)}
        </Card>
      ))}
      <Card>
        <h2 className="font-bold">{t("newCountry")}</h2>
        {form()}
      </Card>
    </section>
  );
}
