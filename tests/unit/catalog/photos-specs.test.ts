import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { addCustomAttribute, deleteCustomAttribute, listAttributesByType, validateSpecifications } from "@/server/catalog/attributes";
import { addProductImage, deleteProductImage, listProductImages, moveProductImage } from "@/server/catalog/images";
import { deleteProduct, getProduct, listStorefrontProducts, saveProduct } from "@/server/catalog/products";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { memoryHas } from "@/server/storage/storage";
import { uploadStoreImage } from "@/server/stores/images";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

async function setup() {
  const [s, other] = await makeStores(2);
  const actor = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const shoes = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
  const { id: productId } = await saveProduct(actor, s.id, {
    productTypeId: shoes.id,
    nameAr: "حذاء",
    price: "100",
    categoryIds: [],
    status: "active",
    featured: false,
    trackStock: false,
    stockQuantity: null,
  });
  const img = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#123456" } }).png().toBuffer();
  return { s, other, actor, shoes, productId, img };
}
const key = (url: string) => new URL(url).pathname.slice(1);

describe("product photos", () => {
  it("adds uploaded photos in order, moves them, first becomes the storefront cover", async () => {
    const { s, actor, productId, img } = await setup();
    const a = await uploadStoreImage(actor, s.id, "product", img);
    const b = await uploadStoreImage(actor, s.id, "product", img);
    await addProductImage(actor, s.id, productId, a.url);
    const second = await addProductImage(actor, s.id, productId, b.url);
    expect((await listProductImages(s.id, productId)).map((i) => i.url)).toEqual([a.url, b.url]);
    await moveProductImage(actor, s.id, second.id, "earlier");
    expect((await listProductImages(s.id, productId)).map((i) => i.url)).toEqual([b.url, a.url]);
    expect((await listStorefrontProducts(s.id))[0].coverUrl).toBe(b.url);
  });

  it("refuses foreign or non-product images, duplicates and a 9th photo", async () => {
    const { s, other, actor, productId, img } = await setup();
    const logo = await uploadStoreImage(actor, s.id, "logo", img);
    const theirs = await uploadStoreImage(actor, other.id, "product", img);
    await expect(addProductImage(actor, s.id, productId, logo.url)).rejects.toMatchObject({ code: "image_invalid" });
    await expect(addProductImage(actor, s.id, productId, theirs.url)).rejects.toMatchObject({ code: "image_invalid" });
    await expect(addProductImage(actor, s.id, productId, "https://evil.example/x.webp")).rejects.toMatchObject({ code: "image_invalid" });
    const first = await uploadStoreImage(actor, s.id, "product", img);
    await addProductImage(actor, s.id, productId, first.url);
    await expect(addProductImage(actor, s.id, productId, first.url)).rejects.toMatchObject({ code: "image_invalid" });
    for (let i = 0; i < 7; i++) await addProductImage(actor, s.id, productId, (await uploadStoreImage(actor, s.id, "product", img)).url);
    const extra = await uploadStoreImage(actor, s.id, "product", img);
    await expect(addProductImage(actor, s.id, productId, extra.url)).rejects.toMatchObject({ code: "too_many_images" });
  });

  it("deleting a photo or the product removes the files; other stores cannot touch them", async () => {
    const { s, other, actor, productId, img } = await setup();
    const a = await uploadStoreImage(actor, s.id, "product", img);
    const b = await uploadStoreImage(actor, s.id, "product", img);
    const ia = await addProductImage(actor, s.id, productId, a.url);
    await addProductImage(actor, s.id, productId, b.url);
    await expect(deleteProductImage(actor, other.id, ia.id)).rejects.toMatchObject({ code: "not_found" });
    await deleteProductImage(actor, s.id, ia.id);
    expect(memoryHas(key(a.url))).toBe(false);
    await deleteProduct(actor, s.id, productId);
    expect(memoryHas(key(b.url))).toBe(false);
  });
});

describe("specifications", () => {
  it("validates values against the product type and stores them on the product", async () => {
    const { s, actor, shoes, productId } = await setup();
    await expect(validateSpecifications(s.id, shoes.id, { material: "جلد" })).resolves.toEqual({ material: "جلد" });
    await expect(validateSpecifications(s.id, shoes.id, { size: "42" })).rejects.toMatchObject({ code: "attribute_invalid" });
    await expect(validateSpecifications(s.id, shoes.id, { unknown: "x" })).rejects.toMatchObject({ code: "attribute_invalid" });
    await expect(validateSpecifications(s.id, shoes.id, { material: "x".repeat(201) })).rejects.toMatchObject({ code: "attribute_invalid" });
    await saveProduct(actor, s.id, {
      id: productId,
      productTypeId: shoes.id,
      nameAr: "حذاء",
      price: "100",
      categoryIds: [],
      status: "active",
      featured: false,
      trackStock: false,
      stockQuantity: null,
      specifications: { material: "جلد طبيعي" },
    });
    expect((await getProduct(s.id, productId))!.attributes).toEqual({ material: "جلد طبيعي" });
  });

  it("store custom fields: only for that store, choice values checked, duplicates refused, delete own only", async () => {
    const { s, other, actor, shoes } = await setup();
    await addCustomAttribute(actor, s.id, { productTypeId: shoes.id, labelAr: "بلد الصنع", kind: "select", options: ["سوريا", "تركيا"] });
    const mine = (await listAttributesByType(s.id))[shoes.id].find((d) => d.labelAr === "بلد الصنع")!;
    expect(mine.custom).toBe(true);
    expect((await listAttributesByType(other.id))[shoes.id].some((d) => d.labelAr === "بلد الصنع")).toBe(false);
    await expect(validateSpecifications(s.id, shoes.id, { [mine.key]: "o1" })).resolves.toEqual({ [mine.key]: "o1" });
    await expect(validateSpecifications(s.id, shoes.id, { [mine.key]: "o9" })).rejects.toMatchObject({ code: "attribute_invalid" });
    await expect(validateSpecifications(other.id, shoes.id, { [mine.key]: "o1" })).rejects.toMatchObject({ code: "attribute_invalid" });
    await expect(addCustomAttribute(actor, s.id, { productTypeId: shoes.id, labelAr: "بلد الصنع", kind: "text", options: [] })).rejects.toMatchObject({ code: "attribute_duplicate" });
    await expect(addCustomAttribute(actor, s.id, { productTypeId: shoes.id, labelAr: "الخامة", kind: "text", options: [] })).rejects.toMatchObject({ code: "attribute_duplicate" });
    await expect(addCustomAttribute(actor, s.id, { productTypeId: shoes.id, labelAr: "لون", kind: "select", options: ["واحد"] })).rejects.toMatchObject({ code: "attribute_invalid" });
    await expect(deleteCustomAttribute(actor, other.id, mine.id)).rejects.toMatchObject({ code: "not_found" });
    const platform = (await listAttributesByType(s.id))[shoes.id].find((d) => !d.custom)!;
    await expect(deleteCustomAttribute(actor, s.id, platform.id)).rejects.toMatchObject({ code: "not_found" });
    await deleteCustomAttribute(actor, s.id, mine.id);
  });
});
