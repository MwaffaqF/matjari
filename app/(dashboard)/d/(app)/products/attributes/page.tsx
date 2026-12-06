import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { CustomFieldForm } from "@/components/dashboard/catalog/custom-field-form";
import { Button } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { listAttributesByType } from "@/server/catalog/attributes";
import { localized } from "@/server/lib/localized";
import { listProductTypeOptions } from "@/server/reference/reference";
import { sectionPath } from "@/server/routing/urls";
import { addCustomAttributeAction, deleteCustomAttributeAction } from "../actions";

export default async function CustomFieldsPage() {
  const { store } = await requireStoreAccess();
  const [t, locale, types, attributes] = await Promise.all([getTranslations("catalog"), getLocale(), listProductTypeOptions(), listAttributesByType(store.id)]);
  const lang = locale === "en" ? "en" : "ar";
  const Chevron = lang === "ar" ? ChevronRight : ChevronLeft;
  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/products")} className="flex min-h-11 items-center gap-1 self-start text-sm font-medium text-link">
        <Chevron aria-hidden className="size-4" />
        {t("backToProducts")}
      </a>
      <h1 className="font-heading text-2xl font-bold">{t("customFields")}</h1>
      <p className="text-sm text-muted-foreground">{t("customFieldsHint")}</p>
      {types.map((ty) => {
        const defs = attributes[ty.id] ?? [];
        return (
          <details key={ty.id} className="rounded-xl border bg-card p-4">
            <summary className="min-h-11 cursor-pointer content-center font-heading text-lg font-bold">{lang === "ar" ? ty.nameAr : ty.nameEn}</summary>
            <ul className="mt-2 flex flex-col divide-y">
              {defs.map((d) => {
                const label = localized(d.labelAr, d.labelEn, lang);
                return (
                  <li key={d.id} className="flex items-center gap-2 py-2">
                    <span className="flex flex-1 flex-col">
                      <span>{label}</span>
                      <span className="text-xs text-muted-foreground">
                        {d.custom ? t("customField") : t("platformField")}
                        {d.kind in { text: 1, number: 1, select: 1, multi_select: 1 } ? ` · ${t(`kinds.${d.kind as "text"}`)}` : ""}
                      </span>
                    </span>
                    {d.custom ? (
                      <ActionForm action={deleteCustomAttributeAction} fields={{ id: d.id }} confirmMessage={t("deleteFieldConfirm", { name: label })}>
                        <Button type="submit" variant="outline">{t("deleteField")}</Button>
                      </ActionForm>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t pt-3">
              <CustomFieldForm productTypeId={ty.id} action={addCustomAttributeAction} />
            </div>
          </details>
        );
      })}
    </section>
  );
}
