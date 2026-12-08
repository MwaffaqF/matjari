import { getLocale, getTranslations } from "next-intl/server";
import { TextField } from "@/components/admin/fields";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listProductTypesAdmin } from "@/server/admin/reference";
import { requirePlatformRole } from "@/server/auth/guards";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";
import { saveProductTypeAction } from "../actions";

export default async function ProductTypesPage() {
  await requirePlatformRole("admin");
  const [t, types, locale] = await Promise.all([getTranslations("admin"), listProductTypesAdmin(), getLocale()]);
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("admin", "/settings")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToSettings")}
      </a>
      <h1 className="text-2xl font-bold">{t("settingsSections.product-types.title")}</h1>
      <ul className="flex flex-col gap-2">
        {types.map((p) => (
          <li key={p.id}>
            <a href={sectionPath("admin", `/settings/product-types/${p.id}`)} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 hover:bg-muted">
              <span className="font-medium">{localized(p.nameAr, p.nameEn, locale === "en" ? "en" : "ar")}</span>
              <span className="font-mono text-xs text-muted-foreground" dir="ltr">{p.key}</span>
              <span className="text-xs text-muted-foreground">{t("typeCounts", { attributes: p._count.attributes, products: p._count.products })}</span>
            </a>
          </li>
        ))}
      </ul>
      <Card>
        <h2 className="font-bold">{t("newProductType")}</h2>
        <ActionForm action={saveProductTypeAction} fields={{}} className="grid gap-2 sm:grid-cols-4 sm:items-end">
          <TextField id="pt-key" name="key" label={t("refKey")} dir="ltr" required />
          <TextField id="pt-ar" name="nameAr" label={t("nameArLabel")} required />
          <TextField id="pt-en" name="nameEn" label={t("nameEnLabel")} dir="ltr" required />
          <Button type="submit" variant="outline">
            {t("add")}
          </Button>
        </ActionForm>
      </Card>
    </section>
  );
}
