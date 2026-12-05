import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { SCOPED_RELATIONS, STORE_SCOPED_MODELS, StoreScopeError, scopedDb, unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeProduct, makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function makeCategory(storeId: string) {
  return unscopedDb.category.create({ data: { storeId, nameAr: "تصنيف" } });
}
async function makeDelivery(storeId: string) {
  return unscopedDb.deliveryMethod.create({ data: { storeId, type: "store_delivery", nameAr: "توصيل" } });
}
async function makeOffer(storeId: string) {
  return unscopedDb.offer.create({
    data: { storeId, nameAr: "عرض", type: "percentage", percentOff: 10, target: "products", startsAt: new Date() },
  });
}

describe("database refuses links between two stores' rows", () => {
  it("required links (composite foreign keys)", async () => {
    const [a, b] = await makeStores(2);
    const pb = await makeProduct(b.id);
    const cb = await makeCategory(b.id);
    const db = await makeDelivery(b.id);
    const ob = await makeOffer(b.id);
    const city = await unscopedDb.city.findFirstOrThrow();
    await expect(unscopedDb.productImage.create({ data: { storeId: a.id, productId: pb.id, url: "x" } })).rejects.toThrow();
    await expect(unscopedDb.productVariant.create({ data: { storeId: a.id, productId: pb.id } })).rejects.toThrow();
    await expect(unscopedDb.productCategory.create({ data: { storeId: a.id, productId: pb.id, categoryId: cb.id } })).rejects.toThrow();
    await expect(unscopedDb.storeCity.create({ data: { storeId: a.id, deliveryMethodId: db.id, cityId: city.id } })).rejects.toThrow();
    await expect(unscopedDb.offerTarget.create({ data: { storeId: a.id, offerId: ob.id } })).rejects.toThrow();
  });

  it("optional links (same-store triggers)", async () => {
    const [a, b] = await makeStores(2);
    const pb = await makeProduct(b.id);
    const cb = await makeCategory(b.id);
    const oa = await makeOffer(a.id);
    await expect(unscopedDb.category.create({ data: { storeId: a.id, nameAr: "فرعي", parentId: cb.id } })).rejects.toThrow();
    await expect(unscopedDb.offerTarget.create({ data: { storeId: a.id, offerId: oa.id, productId: pb.id } })).rejects.toThrow();
    await expect(unscopedDb.offerTarget.create({ data: { storeId: a.id, offerId: oa.id, categoryId: cb.id } })).rejects.toThrow();
    const ca = await makeCategory(a.id);
    const pa = await makeProduct(a.id);
    await expect(unscopedDb.category.create({ data: { storeId: a.id, nameAr: "فرعي", parentId: ca.id } })).resolves.toBeTruthy();
    await expect(unscopedDb.offerTarget.create({ data: { storeId: a.id, offerId: oa.id, productId: pa.id } })).resolves.toBeTruthy();
  });

  it("same-store links still work and cascade", async () => {
    const [a] = await makeStores(1);
    const p = await makeProduct(a.id, { images: 2 });
    const c = await makeCategory(a.id);
    await unscopedDb.productCategory.create({ data: { storeId: a.id, productId: p.id, categoryId: c.id } });
    await unscopedDb.product.delete({ where: { id: p.id } });
    expect(await unscopedDb.productImage.count({ where: { productId: p.id } })).toBe(0);
    expect(await unscopedDb.productCategory.count({ where: { productId: p.id } })).toBe(0);
  });

  it("offer must carry exactly one discount value matching its type", async () => {
    const [a] = await makeStores(1);
    const base = { storeId: a.id, nameAr: "عرض", target: "products" as const, startsAt: new Date() };
    await expect(unscopedDb.offer.create({ data: { ...base, type: "percentage", percentOff: 10, amountOffMinor: 500 } })).rejects.toThrow();
    await expect(unscopedDb.offer.create({ data: { ...base, type: "percentage", percentOff: 150 } })).rejects.toThrow();
    await expect(unscopedDb.offer.create({ data: { ...base, type: "fixed_amount", percentOff: 10 } })).rejects.toThrow();
    await expect(unscopedDb.offer.create({ data: { ...base, type: "fixed_amount", amountOffMinor: 500 } })).resolves.toBeTruthy();
  });
});

describe("scopedDb relation traversal", () => {
  it("refuses include into platform models that fan out to other stores", async () => {
    const [a] = await makeStores(1);
    await makeProduct(a.id);
    await expect(scopedDb(a.id).product.findMany({ include: { productType: { include: { products: true } } } } as never)).rejects.toThrow(StoreScopeError);
    await expect(scopedDb(a.id).storeMember.findMany({ include: { user: true } })).rejects.toThrow(StoreScopeError);
    await expect(scopedDb(a.id).product.findMany({ select: { store: { select: { nameAr: true } } } })).rejects.toThrow(StoreScopeError);
    await expect(scopedDb(a.id).product.findMany({ where: { store: { slug: "x" } } })).rejects.toThrow(StoreScopeError);
  });

  it("allows scoped children and scalar reference reads", async () => {
    const [a] = await makeStores(1);
    const p = await makeProduct(a.id, { images: 2 });
    const got = await scopedDb(a.id).product.findFirst({
      where: { id: p.id, images: { some: { sortOrder: 0 } } },
      include: { images: { orderBy: { sortOrder: "asc" } }, productType: { select: { key: true } }, _count: { select: { images: true } } },
    });
    expect(got!.images).toHaveLength(2);
    expect(got!.productType.key).toBe("general");
    expect(got!._count.images).toBe(2);
  });

  it("refuses a pagination cursor from another store", async () => {
    const [a, b] = await makeStores(2);
    const pb = await makeProduct(b.id);
    const pa = await makeProduct(a.id);
    await expect(scopedDb(a.id).product.findMany({ cursor: { id: pb.id }, take: 5 })).rejects.toThrow(StoreScopeError);
    await expect(scopedDb(a.id).product.findMany({ cursor: { id: pa.id }, take: 5 })).resolves.toHaveLength(1);
  });

  it("SCOPED_RELATIONS matches the schema's relation fields", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const models = new Set([...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]));
    for (const model of STORE_SCOPED_MODELS) {
      const body = schema.match(new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`))![1];
      const relations: Record<string, string> = {};
      for (const line of body.split("\n")) {
        const m = line.match(/^\s+(\w+)\s+([A-Z]\w*)(\[\]|\?)?(\s|$)/);
        if (m && models.has(m[2])) relations[m[1]] = m[2];
      }
      expect(SCOPED_RELATIONS[model], model).toEqual(relations);
    }
  });
});
