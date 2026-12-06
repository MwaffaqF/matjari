import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { PhotosManager } from "@/components/dashboard/catalog/photos-manager";
import { ProductPage } from "@/components/dashboard/catalog/product-page";
import { Button } from "@/components/ui/button";
import { requireStoreAccess } from "@/server/auth/guards";
import { listProductImages, MAX_PRODUCT_IMAGES } from "@/server/catalog/images";
import { getProduct } from "@/server/catalog/products";
import { getStoreSettings } from "@/server/stores/settings";
import { addProductImageAction, deleteProductAction, deleteProductImageAction, moveProductImageAction } from "../actions";

function amount(minor: number | null, decimals: number): string {
  if (minor === null) return "";
  return decimals === 0 ? String(minor) : (minor / 10 ** decimals).toFixed(decimals);
}

export default async function EditProductPage({ params, searchParams }: PageProps<"/d/products/[id]">) {
  const { store } = await requireStoreAccess();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const [t, product, settings, photos] = await Promise.all([
    getTranslations("catalog"),
    getProduct(store.id, id),
    getStoreSettings(store.id),
    listProductImages(store.id, id),
  ]);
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
        specifications: (product.attributes ?? {}) as Record<string, string | number | string[]>,
      }}
      notice={
        <>
          {created ? (
            <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm font-medium">{t("savedAddPhotos")}</p>
          ) : null}
          <PhotosManager
            productId={product.id}
            photos={photos.map((p) => ({ id: p.id, url: p.url }))}
            max={MAX_PRODUCT_IMAGES}
            addAction={addProductImageAction}
            moveAction={moveProductImageAction}
            deleteAction={deleteProductImageAction}
          />
        </>
      }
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
