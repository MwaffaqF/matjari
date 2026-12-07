import { beforeEach, describe, expect, it } from "vitest";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { listProducts, listStorefrontProducts, saveProduct } from "@/server/catalog/products";
import { combinations, comboKey, getVariantSetup, productOutOfStock, saveVariants } from "@/server/catalog/variants";
import { getSetupChecklist } from "@/server/stores/checklist";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [s, other] = await makeStores(2);
  const actor = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  const shoes = await unscopedDb.productType.findFirstOrThrow({ where: { key: "shoes" } });
  const { id } = await saveProduct(actor, s.id, {
    productTypeId: shoes.id,
    nameAr: "حذاء",
    price: "100000",
    categoryIds: [],
    status: "active",
    featured: false,
    trackStock: false,
    stockQuantity: null,
  });
  return { s, other, actor, productId: id };
}

describe("variant helpers", () => {
  it("generates every combination and a stable key", () => {
    expect(combinations([{ key: "size", values: ["41", "42"] }, { key: "color", values: ["black"] }])).toEqual([
      { size: "41", color: "black" },
      { size: "42", color: "black" },
    ]);
    expect(comboKey({ size: "42", color: "black" })).toBe(comboKey({ color: "black", size: "42" }));
  });

  it("out of stock: all active variants at 0; otherwise tracked product quantity", () => {
    expect(productOutOfStock({ trackStock: false, stockQuantity: null }, [{ active: true, stockQuantity: 0 }, { active: true, stockQuantity: 2 }])).toBe(false);
    expect(productOutOfStock({ trackStock: false, stockQuantity: null }, [{ active: true, stockQuantity: 0 }, { active: false, stockQuantity: 5 }])).toBe(true);
    expect(productOutOfStock({ trackStock: false, stockQuantity: null }, [{ active: true, stockQuantity: null }])).toBe(false);
    expect(productOutOfStock({ trackStock: true, stockQuantity: 0 }, [])).toBe(true);
  });
});

describe("saveVariants", () => {
  it("creates combinations with price and stock, updates matches, deactivates removed ones", async () => {
    const { s, actor, productId } = await setup();
    const setupInfo = await getVariantSetup(s.id, productId);
    expect(setupInfo.axes.map((a) => a.key)).toEqual(["size", "color"]);
    await saveVariants(actor, s.id, productId, {
      rows: [
        { values: { size: "41", color: "black" }, price: "", stock: "3", active: true },
        { values: { size: "42", color: "black" }, price: "110,000", stock: "0", active: true },
      ],
    });
    let vs = (await getVariantSetup(s.id, productId)).variants;
    expect(vs).toHaveLength(2);
    expect(vs.find((v) => v.values.size === "42")!.priceMinor).toBe(110000);
    await saveVariants(actor, s.id, productId, { rows: [{ values: { color: "black", size: "42" }, stock: "5", active: true }] });
    vs = (await getVariantSetup(s.id, productId)).variants;
    expect(vs).toHaveLength(2);
    expect(vs.find((v) => v.values.size === "42")!.stockQuantity).toBe(5);
    expect(vs.find((v) => v.values.size === "41")!.active).toBe(false);
  });

  it("refuses unknown axes or values, duplicates, mixed axes, bad stock, and other stores' products", async () => {
    const { s, other, actor, productId } = await setup();
    const bad = async (rows: unknown) => expect(saveVariants(actor, s.id, productId, { rows } as never)).rejects.toMatchObject({ code: "variant_invalid" });
    await bad([{ values: { size: "99" }, active: true }]);
    await bad([{ values: { material: "x" }, active: true }]);
    await bad([{ values: { size: "41" }, active: true }, { values: { size: "41" }, active: true }]);
    await bad([{ values: { size: "41" }, active: true }, { values: { size: "42", color: "black" }, active: true }]);
    await bad([{ values: { size: "41" }, stock: "-1", active: true }]);
    await expect(saveVariants(actor, other.id, productId, { rows: [{ values: { size: "41" }, active: true }] })).rejects.toMatchObject({ code: "not_found" });
    expect(await scopedDb(s.id).productVariant.count()).toBe(0);
  });

  it("product lists and storefront reflect variant stock", async () => {
    const { s, actor, productId } = await setup();
    await saveVariants(actor, s.id, productId, { rows: [{ values: { size: "41" }, stock: "0", active: true }, { values: { size: "42" }, stock: "0", active: true }] });
    expect((await listProducts(s.id))[0]).toMatchObject({ variantCount: 2, outOfStock: true });
    expect((await listStorefrontProducts(s.id))[0].outOfStock).toBe(true);
    await saveVariants(actor, s.id, productId, { rows: [{ values: { size: "41" }, stock: "1", active: true }, { values: { size: "42" }, stock: "0", active: true }] });
    expect((await listStorefrontProducts(s.id))[0].outOfStock).toBe(false);
  });
});

describe("setup checklist", () => {
  it("tracks steps from the store's data", async () => {
    const [s] = await makeStores(1);
    let list = await getSetupChecklist(s.id);
    expect(list.every((c) => !c.done)).toBe(true);
    await unscopedDb.store.update({ where: { id: s.id }, data: { whatsappNumber: "+963944123456" } });
    await scopedDb(s.id).category.create({ data: { nameAr: "رجالي" } });
    list = await getSetupChecklist(s.id);
    expect(list.filter((c) => c.done).map((c) => c.step)).toEqual(["whatsapp", "category"]);
  });
});
