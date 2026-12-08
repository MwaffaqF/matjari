import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CheckField, TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCountryAdmin } from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";
import { saveCityAction } from "../../actions";

export default async function CitiesPage({ params }: PageProps<"/a/settings/locations/[id]">) {
  await requirePlatformRole("admin");
  const { id } = await params;
  const country = await getCountryAdmin(id);
  if (!country) notFound();
  const t = await getTranslations("admin");
  const form = (c?: (typeof country.cities)[number]) => {
    const k = c?.id ?? "new";
    return (
      <ActionForm action={saveCityAction} fields={{ countryId: country.id, ...(c ? { id: c.id } : {}) }} successMessage={t("savedShort")} className="flex flex-wrap items-end gap-2">
        <TextField id={`${k}-ar`} name="nameAr" label={t("nameArLabel")} defaultValue={c?.nameAr} required />
        <TextField id={`${k}-en`} name="nameEn" label={t("nameEnLabel")} defaultValue={c?.nameEn} dir="ltr" required />
        <TextField id={`${k}-sort`} name="sortOrder" label={t("sortOrder")} defaultValue={c?.sortOrder ?? 0} type="number" className="w-24" />
        <CheckField name="enabled" label={t("enabledLabel")} defaultChecked={c?.enabled ?? true} />
        <Button type="submit" variant="outline" size="sm">
          {c ? t("save") : t("add")}
        </Button>
      </ActionForm>
    );
  };
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/settings/locations")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToLocations")}
      </a>
      <h1 className="text-2xl font-bold">{t("citiesOf", { country: country.nameAr })}</h1>
      <Card data-testid="new-city">
        <h2 className="font-bold">{t("newCity")}</h2>
        {form()}
      </Card>
      <Card>
        <ul className="flex flex-col divide-y">
          {country.cities.map((c) => (
            <li key={c.id} className="py-2">
              {form(c)}
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
