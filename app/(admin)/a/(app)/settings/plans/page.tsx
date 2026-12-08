import { getLocale, getTranslations } from "next-intl/server";
import { CheckField, TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listAddOns, listPlans } from "@/server/admin/stores";
import { requirePlatformRole } from "@/server/auth/guards";
import { FEATURE_KEYS } from "@/server/features/features";
import { sectionPath } from "@/server/routing/urls";
import { saveAddOnAction, savePlanAction } from "../actions";

export default async function PlansPage() {
  await requirePlatformRole("admin");
  const [t, plans, addOns, locale] = await Promise.all([getTranslations("admin"), listPlans(), listAddOns(), getLocale()]);
  const planForm = (p?: (typeof plans)[number]) => {
    const k = p?.id ?? "new";
    return (
      <ActionForm action={savePlanAction} fields={p ? { id: p.id } : {}} successMessage={t("savedShort")} className="flex flex-col gap-3">
        <div className="grid gap-2 sm:grid-cols-3">
          {!p ? <TextField id={`${k}-key`} name="key" label={t("refKey")} dir="ltr" required /> : null}
          <TextField id={`${k}-nameAr`} name="nameAr" label={t("nameArLabel")} defaultValue={p?.nameAr} required />
          <TextField id={`${k}-nameEn`} name="nameEn" label={t("nameEnLabel")} defaultValue={p?.nameEn} dir="ltr" required />
          <TextField id={`${k}-staff`} name="staffLimit" label={t("staffLimit")} defaultValue={p?.staffLimit ?? 1} type="number" required />
        </div>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-xs text-muted-foreground">{t("planFeatures")}</legend>
          {FEATURE_KEYS.map((f) => (
            <CheckField key={f} name="features" value={f} label={t(`features.${f}`)} defaultChecked={p?.features.includes(f)} />
          ))}
        </fieldset>
        <CheckField name="isDefault" label={t("defaultPlan")} defaultChecked={p?.isDefault ?? false} />
        <Button type="submit" variant="outline" className="self-start">
          {p ? t("save") : t("addPlan")}
        </Button>
      </ActionForm>
    );
  };
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/settings")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToSettings")}
      </a>
      <h1 className="text-2xl font-bold">{t("settingsSections.plans.title")}</h1>
      {plans.map((p) => (
        <Card key={p.id} data-testid={`plan-${p.key}`}>
          <h2 className="font-bold" dir="ltr">
            {locale === "en" ? p.nameEn : p.nameAr} <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
          </h2>
          {planForm(p)}
        </Card>
      ))}
      <Card>
        <h2 className="font-bold">{t("newPlan")}</h2>
        {planForm()}
      </Card>
      <h2 className="text-xl font-bold">{t("addOnsTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("addOnsHint")}</p>
      <Card>
        <ul className="flex flex-col divide-y">
          {FEATURE_KEYS.map((f) => {
            const a = addOns.find((x) => x.featureKey === f);
            return (
              <li key={f} className="py-3">
                <ActionForm action={saveAddOnAction} fields={{ featureKey: f }} successMessage={t("savedShort")} className="flex flex-wrap items-end gap-2">
                  <span className="w-full font-mono text-xs text-muted-foreground" dir="ltr">
                    {f} {a ? "" : `· ${t("notAnAddOn")}`}
                  </span>
                  <TextField id={`addon-${f}-ar`} name="nameAr" label={t("nameArLabel")} defaultValue={a?.nameAr ?? t(`features.${f}`)} required />
                  <TextField id={`addon-${f}-en`} name="nameEn" label={t("nameEnLabel")} defaultValue={a?.nameEn} dir="ltr" required />
                  <Button type="submit" variant="outline" size="sm">
                    {a ? t("save") : t("makeAddOn")}
                  </Button>
                </ActionForm>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
