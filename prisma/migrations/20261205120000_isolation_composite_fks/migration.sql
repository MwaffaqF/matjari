-- DropForeignKey
ALTER TABLE "OfferTarget" DROP CONSTRAINT "OfferTarget_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "OfferTarget" DROP CONSTRAINT "OfferTarget_offerId_fkey";

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_deliveryMethodId_fkey";

-- DropForeignKey
ALTER TABLE "OrderItem" DROP CONSTRAINT "OrderItem_orderId_fkey";

-- DropForeignKey
ALTER TABLE "OrderStatusChange" DROP CONSTRAINT "OrderStatusChange_orderId_fkey";

-- DropForeignKey
ALTER TABLE "ProductImage" DROP CONSTRAINT "ProductImage_productId_fkey";

-- DropForeignKey
ALTER TABLE "ProductVariant" DROP CONSTRAINT "ProductVariant_productId_fkey";

-- DropForeignKey
ALTER TABLE "StoreCity" DROP CONSTRAINT "StoreCity_deliveryMethodId_fkey";

-- DropForeignKey
ALTER TABLE "_CategoryToProduct" DROP CONSTRAINT "_CategoryToProduct_A_fkey";

-- DropForeignKey
ALTER TABLE "_CategoryToProduct" DROP CONSTRAINT "_CategoryToProduct_B_fkey";

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "amountOffMinor" INTEGER,
ADD COLUMN     "percentOff" INTEGER;
UPDATE "Offer" SET "percentOff" = "value" WHERE "type" = 'percentage';
UPDATE "Offer" SET "amountOffMinor" = "value" WHERE "type" = 'fixed_amount';
ALTER TABLE "Offer" DROP COLUMN "value";

-- CreateTable
CREATE TABLE "ProductCategory" (
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("productId","categoryId")
);

-- Keep existing product/category links (implicit table: A = Category.id, B = Product.id). Cross-store
-- pairs cannot exist through the app; fail loudly rather than drop them silently.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "_CategoryToProduct" j JOIN "Product" p ON p.id = j."B" JOIN "Category" c ON c.id = j."A" WHERE c."storeId" <> p."storeId") THEN
    RAISE EXCEPTION 'cross-store product/category links found; fix them before migrating';
  END IF;
END $$;
INSERT INTO "ProductCategory" ("storeId", "productId", "categoryId")
SELECT p."storeId", j."B", j."A" FROM "_CategoryToProduct" j JOIN "Product" p ON p.id = j."B";

-- DropTable
DROP TABLE "_CategoryToProduct";



-- CreateIndex
CREATE INDEX "ProductCategory_storeId_idx" ON "ProductCategory"("storeId");

-- CreateIndex
CREATE INDEX "ProductCategory_categoryId_idx" ON "ProductCategory"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_storeId_id_key" ON "Category"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryMethod_storeId_id_key" ON "DeliveryMethod"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_storeId_id_key" ON "Offer"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OfferTarget_storeId_id_key" ON "OfferTarget"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Order_storeId_id_key" ON "Order"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_storeId_id_key" ON "OrderItem"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderStatusChange_storeId_id_key" ON "OrderStatusChange"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Product_storeId_id_key" ON "Product"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImage_storeId_id_key" ON "ProductImage"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_storeId_id_key" ON "ProductVariant"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StoreCity_storeId_id_key" ON "StoreCity"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StoreFeature_storeId_id_key" ON "StoreFeature"("storeId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StoreMember_storeId_id_key" ON "StoreMember"("storeId", "id");

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_storeId_productId_fkey" FOREIGN KEY ("storeId", "productId") REFERENCES "Product"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_storeId_categoryId_fkey" FOREIGN KEY ("storeId", "categoryId") REFERENCES "Category"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_storeId_productId_fkey" FOREIGN KEY ("storeId", "productId") REFERENCES "Product"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_storeId_productId_fkey" FOREIGN KEY ("storeId", "productId") REFERENCES "Product"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OfferTarget" ADD CONSTRAINT "OfferTarget_storeId_offerId_fkey" FOREIGN KEY ("storeId", "offerId") REFERENCES "Offer"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OfferTarget" ADD CONSTRAINT "OfferTarget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreCity" ADD CONSTRAINT "StoreCity_storeId_deliveryMethodId_fkey" FOREIGN KEY ("storeId", "deliveryMethodId") REFERENCES "DeliveryMethod"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_storeId_deliveryMethodId_fkey" FOREIGN KEY ("storeId", "deliveryMethodId") REFERENCES "DeliveryMethod"("storeId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_storeId_orderId_fkey" FOREIGN KEY ("storeId", "orderId") REFERENCES "Order"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderStatusChange" ADD CONSTRAINT "OrderStatusChange_storeId_orderId_fkey" FOREIGN KEY ("storeId", "orderId") REFERENCES "Order"("storeId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- Offer: exactly one discount value, matching the offer type (IS NOT NULL so a missing value fails)
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_discount_value_check" CHECK (
  ("type" = 'percentage' AND "percentOff" IS NOT NULL AND "percentOff" BETWEEN 1 AND 100 AND "amountOffMinor" IS NULL)
  OR ("type" = 'fixed_amount' AND "amountOffMinor" IS NOT NULL AND "amountOffMinor" > 0 AND "percentOff" IS NULL)
);

-- A row never changes store: storeId is immutable on every store-owned table.
CREATE OR REPLACE FUNCTION matjari_store_id_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW."storeId" IS DISTINCT FROM OLD."storeId" THEN
    RAISE EXCEPTION '%.storeId cannot be changed', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['StoreMember','StoreFeature','Category','Product','ProductCategory','ProductImage','ProductVariant',
    'Offer','OfferTarget','DeliveryMethod','StoreCity','Order','OrderItem','OrderStatusChange'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF "storeId" ON %I FOR EACH ROW EXECUTE FUNCTION matjari_store_id_immutable()',
      t || '_store_id_immutable', t);
  END LOOP;
END $$;

-- Same-store guard for OPTIONAL links (Prisma cannot model composite foreign keys on optional relations).
-- TG_ARGV[0] = referenced table, TG_ARGV[1] = foreign key column on NEW.
CREATE OR REPLACE FUNCTION matjari_assert_same_store() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  ref_id text := to_jsonb(NEW) ->> TG_ARGV[1];
  ref_store text;
BEGIN
  IF ref_id IS NULL THEN
    RETURN NEW;
  END IF;
  EXECUTE format('SELECT "storeId" FROM %I WHERE id = $1', TG_ARGV[0]) INTO ref_store USING ref_id;
  IF ref_store IS DISTINCT FROM NEW."storeId" THEN
    RAISE EXCEPTION 'cross-store link: %.% points to a % row of another store', TG_TABLE_NAME, TG_ARGV[1], TG_ARGV[0]
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Category_parent_same_store" BEFORE INSERT OR UPDATE OF "parentId", "storeId" ON "Category"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('Category', 'parentId');
CREATE TRIGGER "OfferTarget_product_same_store" BEFORE INSERT OR UPDATE OF "productId", "storeId" ON "OfferTarget"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('Product', 'productId');
CREATE TRIGGER "OfferTarget_category_same_store" BEFORE INSERT OR UPDATE OF "categoryId", "storeId" ON "OfferTarget"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('Category', 'categoryId');
CREATE TRIGGER "OrderItem_product_same_store" BEFORE INSERT OR UPDATE OF "productId", "storeId" ON "OrderItem"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('Product', 'productId');
CREATE TRIGGER "OrderItem_variant_same_store" BEFORE INSERT OR UPDATE OF "variantId", "storeId" ON "OrderItem"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('ProductVariant', 'variantId');
CREATE TRIGGER "OrderItem_offer_same_store" BEFORE INSERT OR UPDATE OF "offerId", "storeId" ON "OrderItem"
  FOR EACH ROW EXECUTE FUNCTION matjari_assert_same_store('Offer', 'offerId');
