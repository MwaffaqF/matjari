-- AlterTable
ALTER TABLE "OfferTarget" ADD COLUMN     "excluded" BOOLEAN NOT NULL DEFAULT false;

-- A target is exactly one of: a category, a product, or an excluded product.
ALTER TABLE "OfferTarget" ADD CONSTRAINT "OfferTarget_kind_check" CHECK (
  ("categoryId" IS NOT NULL AND "productId" IS NULL AND "excluded" = false)
  OR ("productId" IS NOT NULL AND "categoryId" IS NULL)
);
