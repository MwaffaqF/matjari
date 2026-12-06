import { beforeEach, describe, expect, it } from "vitest";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { deleteCategory, listCategories, moveCategory, saveCategory } from "@/server/catalog/categories";
import {
  deleteProduct,
  getProduct,
  listProducts,
  listStorefrontCategories,
  listStorefrontProducts,
  saveProduct,
  setProductInStock,
  setProductPrice,
  setProductStatus,
} from "@/server/catalog/products";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [s, other] = await makeStores(2);
  const actor = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const type = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
  return { s, other, actor, type };
}

const base = (typeId: string) => ({
  productTypeId: typeId,
  nameAr: "حذاء رياضي",
  price: "150,000",
  categoryIds: [] as string[],
  status: "active" as const,
  featured: false,
  trackStock: false,
  stockQuantity: null,
});

describe("categories", () => {
  it("builds a one-level tree, keeps order, moves and deletes", async () => {
    const { s, actor } = await setup();
    const men = await saveCategory(actor, s.id, { nameAr: "رجالي", visible: true });
    const women = await saveCategory(actor, s.id, { nameAr: "نسائي", visible: true });
    await saveCategory(actor, s.id, { nameAr: "رياضي", parentId: men.id, visible: true });
    let tree = await listCategories(s.id);
    expect(tree.map((c) => c.nameAr)).toEqual(["رجالي", "نسائي"]);
    expect(tree[0].children.map((c) => c.nameAr)).toEqual(["رياضي"]);
    await moveCategory(actor, s.id, women.id, "up");
    tree = await listCategories(s.id);
    expect(tree.map((c) => c.nameAr)).toEqual(["نسائي", "رجالي"]);
    await expect(deleteCategory(actor, s.id, men.id)).rejects.toMatchObject({ code: "has_children" });
    await deleteCategory(actor, s.id, women.id);
    expect((await listCategories(s.id)).map((c) => c.nameAr)).toEqual(["رجالي"]);
  });

  it("refuses a sub-category as parent, self as parent, and another store's category", async () => {
    const { s, other, actor } = await setup();
    const men = await saveCategory(actor, s.id, { nameAr: "رجالي", visible: true });
    const sub = await saveCategory(actor, s.id, { nameAr: "رياضي", parentId: men.id, visible: true });
    await expect(saveCategory(actor, s.id, { nameAr: "x", parentId: sub.id, visible: true })).rejects.toMatchObject({ code: "parent_invalid" });
    await expect(saveCategory(actor, s.id, { id: men.id, nameAr: "x", parentId: men.id, visible: true })).rejects.toMatchObject({ code: "parent_invalid" });
    const theirs = await scopedDb(other.id).category.create({ data: { nameAr: "لهم" } });
    await expect(saveCategory(actor, s.id, { nameAr: "x", parentId: theirs.id, visible: true })).rejects.toMatchObject({ code: "parent_invalid" });
    await expect(saveCategory(actor, s.id, { id: theirs.id, nameAr: "سرقة", visible: true })).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteCategory(actor, s.id, theirs.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("products", () => {
  it("creates with parsed price, compare-at and categories; edits replace categories", async () => {
    const { s, actor, type } = await setup();
    const c1 = await saveCategory(actor, s.id, { nameAr: "رجالي", visible: true });
    const c2 = await saveCategory(actor, s.id, { nameAr: "نسائي", visible: true });
    const { id } = await saveProduct(actor, s.id, { ...base(type.id), price: "150,000 ل.س", compareAt: "٢٠٠٠٠٠", categoryIds: [c1.id] });
    let p = await getProduct(s.id, id);
    expect(p!.priceMinor).toBe(150000);
    expect(p!.compareAtMinor).toBe(200000);
    expect(p!.categoryIds).toEqual([c1.id]);
    await saveProduct(actor, s.id, { ...base(type.id), id, categoryIds: [c2.id], trackStock: true, stockQuantity: 4 });
    p = await getProduct(s.id, id);
    expect(p!.categoryIds).toEqual([c2.id]);
    expect(p!.compareAtMinor).toBeNull();
    expect(p!.stockQuantity).toBe(4);
    expect(await unscopedDb.auditLog.count({ where: { storeId: s.id, action: { startsWith: "catalog.product_" } } })).toBe(2);
  });

  it("validates prices and refuses other stores' categories and products", async () => {
    const { s, other, actor, type } = await setup();
    await expect(saveProduct(actor, s.id, { ...base(type.id), price: "1,5" })).rejects.toMatchObject({ code: "price_invalid" });
    await expect(saveProduct(actor, s.id, { ...base(type.id), price: "100", compareAt: "90" })).rejects.toMatchObject({ code: "compare_at_invalid" });
    await expect(saveProduct(actor, s.id, { ...base(type.id), productTypeId: "nope" })).rejects.toMatchObject({ code: "type_invalid" });
    const theirCat = await scopedDb(other.id).category.create({ data: { nameAr: "لهم" } });
    await expect(saveProduct(actor, s.id, { ...base(type.id), categoryIds: [theirCat.id] })).rejects.toMatchObject({ code: "category_invalid" });
    const theirs = await saveProduct(actor, other.id, base(type.id));
    await expect(saveProduct(actor, s.id, { ...base(type.id), id: theirs.id, nameAr: "سرقة" })).rejects.toMatchObject({ code: "not_found" });
    await expect(setProductStatus(actor, s.id, theirs.id, "hidden")).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteProduct(actor, s.id, theirs.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await getProduct(other.id, theirs.id))!.nameAr).toBe("حذاء رياضي");
  });

  it("quick toggles: hide/show, out of stock/in stock, price edit drops an invalid compare-at", async () => {
    const { s, actor, type } = await setup();
    const { id } = await saveProduct(actor, s.id, { ...base(type.id), price: "100", compareAt: "150" });
    await setProductStatus(actor, s.id, id, "hidden");
    expect((await getProduct(s.id, id))!.status).toBe("hidden");
    await setProductInStock(actor, s.id, id, false);
    expect(await listProducts(s.id, { outOfStock: true })).toHaveLength(1);
    await setProductInStock(actor, s.id, id, true);
    expect(await listProducts(s.id, { outOfStock: true })).toHaveLength(0);
    await setProductPrice(actor, s.id, id, "200");
    const p = await getProduct(s.id, id);
    expect([p!.priceMinor, p!.compareAtMinor]).toEqual([200, null]);
  });

  it("searches by Arabic or English name and filters by category", async () => {
    const { s, actor, type } = await setup();
    const cat = await saveCategory(actor, s.id, { nameAr: "رجالي", visible: true });
    await saveProduct(actor, s.id, { ...base(type.id), nameAr: "حذاء جلد", nameEn: "Leather shoe", categoryIds: [cat.id] });
    await saveProduct(actor, s.id, { ...base(type.id), nameAr: "صندل" });
    expect((await listProducts(s.id, { q: "جلد" })).map((p) => p.nameAr)).toEqual(["حذاء جلد"]);
    expect((await listProducts(s.id, { q: "leather" })).map((p) => p.nameAr)).toEqual(["حذاء جلد"]);
    expect((await listProducts(s.id, { categoryId: cat.id })).map((p) => p.nameAr)).toEqual(["حذاء جلد"]);
  });
});

describe("storefront", () => {
  it("shows only active products, featured first; categories only when they have active products", async () => {
    const { s, actor, type } = await setup();
    const men = await saveCategory(actor, s.id, { nameAr: "رجالي", visible: true });
    const sport = await saveCategory(actor, s.id, { nameAr: "رياضي", parentId: men.id, visible: true });
    await saveCategory(actor, s.id, { nameAr: "فارغ", visible: true });
    await saveCategory(actor, s.id, { nameAr: "مخفي", visible: false });
    await saveProduct(actor, s.id, { ...base(type.id), nameAr: "عادي", categoryIds: [sport.id] });
    await saveProduct(actor, s.id, { ...base(type.id), nameAr: "مميز", featured: true });
    await saveProduct(actor, s.id, { ...base(type.id), nameAr: "مسودة", status: "draft" });
    const all = await listStorefrontProducts(s.id);
    expect(all.map((p) => p.nameAr)).toEqual(["مميز", "عادي"]);
    expect((await listStorefrontProducts(s.id, men.id)).map((p) => p.nameAr)).toEqual(["عادي"]);
    expect((await listStorefrontCategories(s.id)).map((c) => c.nameAr)).toEqual(["رجالي"]);
  });
});
