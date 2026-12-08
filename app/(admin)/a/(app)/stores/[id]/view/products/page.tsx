import { requirePlatformRole } from "@/server/auth/guards";
import { getTranslations } from "next-intl/server";
import { StoreView } from "@/components/admin/store-view";
import { listProducts } from "@/server/catalog/products";
import { localized } from "@/server/lib/localized";
import { formatMoney } from "@/server/lib/money";
import { loadStoreView } from "../load";

export default async function ViewProductsPage({ params }: PageProps<"/a/stores/[id]/view/products">) {
  const user = await requirePlatformRole("support");
  const { id } = await params;
  const { store, lang } = await loadStoreView(user.id, id, "products");
  const [t, products] = await Promise.all([getTranslations("catalog"), listProducts(store.id)]);
  return (
    <StoreView store={store} tab="products">
      {products.length === 0 ? <p className="py-6 text-center text-muted-foreground">{t("empty")}</p> : null}
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {products.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span className="font-medium">{localized(p.nameAr, p.nameEn, lang)}</span>
            <span className="text-muted-foreground">
              {t(`status.${p.status}`)}
              {p.outOfStock ? ` · ${t("outOfStock")}` : ""}
              {p.variantCount ? ` · ${t("variantCount", { count: p.variantCount })}` : ""}
            </span>
            <span className="font-bold">{formatMoney(p.priceMinor, store.currency, lang)}</span>
          </li>
        ))}
      </ul>
    </StoreView>
  );
}
