import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { ProductPage } from "@/components/dashboard/catalog/product-page";
import { Button } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { getProduct } from "@/server/catalog/products";
import { getStoreSettings } from "@/server/stores/settings";
import { deleteProductAction } from "../actions";

function amount(minor: number | null, decimals: number): string {
  if (minor === null) return "";
  return decimals === 0 ? String(minor) : (minor / 10 ** decimals).toFixed(decimals);
}

export default async function EditProductPage({ params }: PageProps<"/d/products/[id]">) {
  const { store } = await requireStoreAccess();
  const { id } = await params;
  const [t, product, settings] = await Promise.all([getTranslations("catalog"), getProduct(store.id, id), getStoreSettings(store.id)]);
  if (!product) notFound();
  const d = settings.currency.decimals;
  return (
    <ProductPage
      storeId={store.id}
      title={t("editProduct")}
      values={{
        id: product.id,
        productTypeId: product.productTypeId,
        nameAr: product.nameAr,
        nameEn: product.nameEn ?? "",
        descriptionAr: product.descriptionAr ?? "",
        descriptionEn: product.descriptionEn ?? "",
        price: amount(product.priceMinor, d),
        compareAt: amount(product.compareAtMinor, d),
        sku: product.sku ?? "",
        categoryIds: product.categoryIds,
        status: product.status,
        featured: product.featured,
        trackStock: product.trackStock,
        stockQuantity: product.stockQuantity === null ? "" : String(product.stockQuantity),
      }}
      extra={
        <ActionForm action={deleteProductAction} fields={{ productId: product.id }} confirmMessage={t("deleteConfirm", { name: product.nameAr })} className="mt-4 border-t pt-4">
          <Button type="submit" variant="outline" className="w-full text-destructive">
            {t("delete")}
          </Button>
        </ActionForm>
      }
    />
  );
}
