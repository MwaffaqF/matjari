import { getTranslations } from "next-intl/server";
import { CheckField, TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { listLocationsAdmin } from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { saveCurrencyAction } from "../actions";

export default async function CurrenciesPage() {
  await requirePlatformRole("admin");
  const [t, { currencies }] = await Promise.all([getTranslations("admin"), listLocationsAdmin()]);
  const form = (c?: (typeof currencies)[number]) => {
    const k = c?.id ?? "new";
    return (
      <ActionForm action={saveCurrencyAction} fields={c ? { id: c.id } : {}} successMessage={t("savedShort")} className="flex flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-4">
          {!c ? <TextField id={`${k}-code`} name="code" label={t("currencyCode")} dir="ltr" required /> : null}
          <TextField id={`${k}-ar`} name="nameAr" label={t("nameArLabel")} defaultValue={c?.nameAr} required />
          <TextField id={`${k}-en`} name="nameEn" label={t("nameEnLabel")} defaultValue={c?.nameEn} dir="ltr" required />
          <TextField id={`${k}-sar`} name="symbolAr" label={t("symbolAr")} defaultValue={c?.symbolAr} required />
          <TextField id={`${k}-sen`} name="symbolEn" label={t("symbolEn")} defaultValue={c?.symbolEn} dir="ltr" required />
          <TextField id={`${k}-dec`} name="decimals" label={t("decimals")} defaultValue={c?.decimals ?? 0} type="number" required />
          <div className="flex flex-col gap-1">
            <label htmlFor={`${k}-pos`} className="text-xs text-muted-foreground">
              {t("symbolPosition")}
            </label>
            <NativeSelect id={`${k}-pos`} name="symbolPosition" defaultValue={c?.symbolPosition ?? "after"}>
              <option value="after">{t("symbolAfter")}</option>
              <option value="before">{t("symbolBefore")}</option>
            </NativeSelect>
          </div>
        </div>
        <CheckField name="enabled" label={t("enabledLabel")} defaultChecked={c?.enabled ?? true} />
        {c && c._count.stores > 0 ? <p className="text-xs text-muted-foreground">{t("decimalsLockedHint", { count: c._count.stores })}</p> : null}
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
      <h1 className="text-2xl font-bold">{t("settingsSections.currencies.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("currenciesHint")}</p>
      {currencies.map((c) => (
        <Card key={c.id} data-testid={`currency-${c.code}`}>
          <h2 className="font-bold" dir="ltr">{c.code}</h2>
          {form(c)}
        </Card>
      ))}
      <Card>
        <h2 className="font-bold">{t("newCurrency")}</h2>
        {form()}
      </Card>
    </section>
  );
}
