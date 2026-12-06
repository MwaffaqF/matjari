import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { CategoryForm } from "@/components/dashboard/catalog/category-form";
import { Button } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { listCategories, type CategoryRow } from "@/server/catalog/categories";
import { localized } from "@/server/lib/localized";
import { sectionPath } from "@/server/routing/urls";
import { deleteCategoryAction, moveCategoryAction, saveCategoryAction } from "../actions";

export default async function CategoriesPage() {
  const { store } = await requireStoreAccess();
  const [t, locale, categories] = await Promise.all([getTranslations("catalog"), getLocale(), listCategories(store.id)]);
  const lang = locale === "en" ? "en" : "ar";
  const Chevron = lang === "ar" ? ChevronRight : ChevronLeft;
  const parents = categories.map((c) => ({ id: c.id, name: localized(c.nameAr, c.nameEn, lang) }));

  const row = (c: CategoryRow, index: number, siblings: CategoryRow[]) => {
    const name = localized(c.nameAr, c.nameEn, lang);
    return (
      <li key={c.id} className={c.parentId ? "border-t ps-6" : "border-t first:border-t-0"}>
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="flex flex-1 flex-col">
            <span className="font-medium">{name}</span>
            <span className="text-xs text-muted-foreground">
              {t("productCount", { count: c.productCount })}
              {c.visible ? "" : ` · ${t("hiddenBadge")}`}
            </span>
          </span>
          <ActionForm action={moveCategoryAction} fields={{ id: c.id, direction: "up" }}>
            <Button type="submit" variant="outline" size="icon" disabled={index === 0} aria-label={`${t("moveUp")} — ${name}`}>
              <ArrowUp aria-hidden />
            </Button>
          </ActionForm>
          <ActionForm action={moveCategoryAction} fields={{ id: c.id, direction: "down" }}>
            <Button type="submit" variant="outline" size="icon" disabled={index === siblings.length - 1} aria-label={`${t("moveDown")} — ${name}`}>
              <ArrowDown aria-hidden />
            </Button>
          </ActionForm>
        </div>
        <details className="px-3 pb-3">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-link">{t("edit")}</summary>
          <div className="mt-2 flex flex-col gap-3">
            <CategoryForm
              action={saveCategoryAction}
              parents={parents}
              submitLabel={t("save")}
              initial={{ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn ?? "", parentId: c.parentId, visible: c.visible }}
            />
            <ActionForm action={deleteCategoryAction} fields={{ id: c.id }} confirmMessage={t("categoryDeleteConfirm", { name })}>
              <Button type="submit" variant="outline" className="w-full text-destructive">{t("delete")}</Button>
            </ActionForm>
          </div>
        </details>
        {c.children.length > 0 ? <ul>{c.children.map((ch, i, all) => row(ch, i, all))}</ul> : null}
      </li>
    );
  };

  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/products")} className="flex min-h-11 items-center gap-1 self-start text-sm font-medium text-link">
        <Chevron aria-hidden className="size-4" />
        {t("backToProducts")}
      </a>
      <h1 className="font-heading text-2xl font-bold">{t("categories")}</h1>
      {categories.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-6 text-center text-muted-foreground">{t("categoriesEmpty")}</p>
      ) : (
        <ul className="rounded-xl border bg-card">{categories.map((c, i, all) => row(c, i, all))}</ul>
      )}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-heading text-lg font-bold">{t("addCategory")}</h2>
        <CategoryForm action={saveCategoryAction} parents={parents} submitLabel={t("addCategory")} />
      </div>
    </section>
  );
}
