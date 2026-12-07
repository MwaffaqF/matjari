import { ImageIcon, Plus, Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { requireStoreAccess } from "@/server/auth/guards";
import { listCategories } from "@/server/catalog/categories";
import { listProducts, PRODUCT_STATUSES } from "@/server/catalog/products";
import { localized } from "@/server/lib/localized";
import { formatMoney } from "@/server/lib/money";
import { sectionPath } from "@/server/routing/urls";
import { getStoreSettings } from "@/server/stores/settings";
import { setStatusAction, setStockAction } from "./actions";

export default async function ProductsPage({ searchParams }: PageProps<"/d/products">) {
  const { store } = await requireStoreAccess();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q);
  const c = one(sp.c);
  const s = one(sp.s);
  const status = (PRODUCT_STATUSES as readonly string[]).includes(s) ? (s as (typeof PRODUCT_STATUSES)[number]) : undefined;
  const [t, locale, settings, categories, products] = await Promise.all([
    getTranslations("catalog"),
    getLocale(),
    getStoreSettings(store.id),
    listCategories(store.id),
    listProducts(store.id, { q, categoryId: c || undefined, status, outOfStock: s === "out" }),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const flatCats = categories.flatMap((x) => [x, ...x.children]);
  const filtered = Boolean(q || c || s);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-bold">{t("products")}</h1>
        <a href={sectionPath("dashboard", "/products/new")} className={buttonVariants()}>
          <Plus aria-hidden />
          {t("addProduct")}
        </a>
      </div>
      <div className="flex flex-wrap gap-x-4">
        <a href={sectionPath("dashboard", "/products/categories")} className="min-h-11 content-center text-sm font-medium text-link underline underline-offset-4">
          {t("manageCategories")}
        </a>
        <a href={sectionPath("dashboard", "/products/attributes")} className="min-h-11 content-center text-sm font-medium text-link underline underline-offset-4">
          {t("customFields")}
        </a>
      </div>

      <form method="get" className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-end">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder={t("search")} aria-label={t("search")} className="ps-9" />
        </div>
        <NativeSelect name="c" defaultValue={c} aria-label={t("allCategories")}>
          <option value="">{t("allCategories")}</option>
          {flatCats.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.parentId ? "— " : ""}
              {localized(cat.nameAr, cat.nameEn, lang)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="s" defaultValue={s} aria-label={t("allStatuses")}>
          <option value="">{t("allStatuses")}</option>
          {PRODUCT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {t(`status.${st}`)}
            </option>
          ))}
          <option value="out">{t("outOfStockOnly")}</option>
        </NativeSelect>
        <Button type="submit" variant="outline">{t("filter")}</Button>
      </form>

      {products.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">{filtered ? t("noResults") : t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card">
          {products.map((p) => {
            const out = p.outOfStock;
            return (
              <li key={p.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                <a href={sectionPath("dashboard", `/products/${p.id}`)} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {p.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
                      <img src={p.coverUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <ImageIcon aria-hidden className="size-6 text-muted-foreground" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{localized(p.nameAr, p.nameEn, lang)}</span>
                    <span className="text-sm">{formatMoney(p.priceMinor, settings.currency, lang)}</span>
                    <span className="flex flex-wrap gap-1 text-xs">
                      <span className="rounded-full bg-badge px-2 py-0.5 text-badge-foreground">{t(`status.${p.status}`)}</span>
                      {out ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">{t("outOfStock")}</span> : null}
                      {p.variantCount > 0 ? <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{t("variantCount", { count: p.variantCount })}</span> : null}
                    </span>
                  </span>
                </a>
                <div className="flex gap-2">
                  <ActionForm action={setStatusAction} fields={{ productId: p.id, status: p.status === "active" ? "hidden" : "active" }}>
                    <Button type="submit" variant="outline" aria-label={`${p.status === "active" ? t("hide") : t("show")} — ${p.nameAr}`}>
                      {p.status === "active" ? t("hide") : t("show")}
                    </Button>
                  </ActionForm>
                  {p.variantCount === 0 ? (
                    <ActionForm action={setStockAction} fields={{ productId: p.id, inStock: out ? "true" : "false" }}>
                      <Button type="submit" variant="outline" aria-label={`${out ? t("markIn") : t("markOut")} — ${p.nameAr}`}>
                        {out ? t("markIn") : t("markOut")}
                      </Button>
                    </ActionForm>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
