import { getTranslations } from "next-intl/server";
import { ProductPage } from "@/components/dashboard/catalog/product-page";
import { requireStoreAccess } from "@/server/auth/guards";

export default async function NewProductPage() {
  const { store } = await requireStoreAccess();
  const t = await getTranslations("catalog");
  return (
    <ProductPage
      storeId={store.id}
      title={t("newProduct")}
      values={{ nameAr: "", nameEn: "", descriptionAr: "", descriptionEn: "", price: "", compareAt: "", sku: "", categoryIds: [], status: "active", featured: false, trackStock: false, stockQuantity: "", specifications: {} }}
    />
  );
}
