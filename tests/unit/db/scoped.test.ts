import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { STORE_SCOPED_MODELS, StoreScopeError, scopedDb, unscopedDb } from "@/server/db/client";
import { makeStores } from "../../setup/factories";
import { truncateAll } from "../../setup/db";

beforeEach(async () => {
  await truncateAll();
});

describe("scopedDb: brief isolation tests", () => {
  it("never returns another store's rows", async () => {
    const [a, b] = await makeStores(2); // test helper creating two active stores
    const cat = await scopedDb(b.id).category.create({ data: { nameAr: "أحذية", sortOrder: 0 } });
    expect(await scopedDb(a.id).category.findMany()).toEqual([]);
    expect(await scopedDb(a.id).category.findUnique({ where: { id: cat.id } })).toBeNull();
    expect(await scopedDb(a.id).category.count()).toBe(0);
  });

  it("cannot update or delete another store's rows", async () => {
    const [a, b] = await makeStores(2);
    const cat = await scopedDb(b.id).category.create({ data: { nameAr: "أحذية", sortOrder: 0 } });
    const res = await scopedDb(a.id).category.updateMany({ where: { id: cat.id }, data: { nameAr: "x" } });
    expect(res.count).toBe(0);
    await expect(scopedDb(a.id).category.delete({ where: { id: cat.id } })).rejects.toThrow();
    expect((await unscopedDb.category.findUniqueOrThrow({ where: { id: cat.id } })).nameAr).toBe("أحذية");
  });

  it("sets storeId on create and rejects a foreign storeId", async () => {
    const [a, b] = await makeStores(2);
    const cat = await scopedDb(a.id).category.create({ data: { nameAr: "حقائب", sortOrder: 0 } });
    expect(cat.storeId).toBe(a.id);
    await expect(scopedDb(a.id).category.create({ data: { nameAr: "x", sortOrder: 0, storeId: b.id } }))
      .rejects.toThrow(StoreScopeError);
  });
});

describe("scopedDb: reads", () => {
  it("findUniqueOrThrow, findFirst and findFirstOrThrow only see the scoped store", async () => {
    const [a, b] = await makeStores(2);
    const own = await scopedDb(a.id).category.create({ data: { nameAr: "own", sortOrder: 0 } });
    const foreign = await scopedDb(b.id).category.create({ data: { nameAr: "foreign", sortOrder: 0 } });
    expect((await scopedDb(a.id).category.findUniqueOrThrow({ where: { id: own.id } })).id).toBe(own.id);
    await expect(scopedDb(a.id).category.findUniqueOrThrow({ where: { id: foreign.id } })).rejects.toThrow();
    expect(await scopedDb(a.id).category.findFirst({ where: { id: foreign.id } })).toBeNull();
    await expect(scopedDb(a.id).category.findFirstOrThrow({ where: { id: foreign.id } })).rejects.toThrow();
    // OR across stores is still AND-ed with the scope.
    const rows = await scopedDb(a.id).category.findMany({ where: { OR: [{ id: foreign.id }, { id: own.id }] } });
    expect(rows.map((r) => r.id)).toEqual([own.id]);
  });

  it("executes findUnique as findFirst (a non-unique where is only valid for findFirst)", async () => {
    const [a] = await makeStores(1);
    await scopedDb(a.id).category.create({ data: { nameAr: "only", sortOrder: 0 } });
    // Cast: plain findUnique would reject this where at validation; the rewrite makes it a findFirst.
    const row = await scopedDb(a.id).category.findUnique({ where: { nameAr: "only" } as never });
    expect(row?.nameAr).toBe("only");
    await expect(scopedDb(a.id).category.findUniqueOrThrow({ where: { id: "missing" } })).rejects.toMatchObject({
      code: "P2025",
    });
  });

  it("findUnique keeps select/include and works with compound unique keys", async () => {
    const [a, b] = await makeStores(2);
    await scopedDb(a.id).storeFeature.create({ data: { featureKey: "offers" } });
    await scopedDb(b.id).storeFeature.create({ data: { featureKey: "custom_domain" } });
    const own = await scopedDb(a.id).storeFeature.findUnique({
      where: { storeId_featureKey: { storeId: a.id, featureKey: "offers" } },
      select: { featureKey: true, store: { select: { id: true } } },
    });
    expect(own).toEqual({ featureKey: "offers", store: { id: a.id } });
    await expect(
      scopedDb(a.id).storeFeature.findUnique({
        where: { storeId_featureKey: { storeId: b.id, featureKey: "custom_domain" } },
      }),
    ).rejects.toThrow(StoreScopeError);
  });

  it("concurrent findUnique calls for different stores do not leak through batching", async () => {
    const [a, b] = await makeStores(2);
    const ca = await scopedDb(a.id).category.create({ data: { nameAr: "a", sortOrder: 0 } });
    const cb = await scopedDb(b.id).category.create({ data: { nameAr: "b", sortOrder: 0 } });
    const results = await Promise.all([
      scopedDb(a.id).category.findUnique({ where: { id: ca.id } }),
      scopedDb(a.id).category.findUnique({ where: { id: cb.id } }),
      scopedDb(b.id).category.findUnique({ where: { id: ca.id } }),
      scopedDb(b.id).category.findUnique({ where: { id: cb.id } }),
    ]);
    expect(results.map((r) => r?.id ?? null)).toEqual([ca.id, null, null, cb.id]);
  });

  it("aggregate and groupBy only cover the scoped store", async () => {
    const [a, b] = await makeStores(2);
    await scopedDb(a.id).category.createMany({ data: [{ nameAr: "1", sortOrder: 1 }, { nameAr: "2", sortOrder: 2 }] });
    await scopedDb(b.id).category.createMany({ data: [{ nameAr: "3", sortOrder: 100 }] });
    const agg = await scopedDb(a.id).category.aggregate({ _sum: { sortOrder: true }, _count: { _all: true } });
    expect(agg._sum.sortOrder).toBe(3);
    expect(agg._count._all).toBe(2);
    const groups = await scopedDb(a.id).category.groupBy({ by: ["storeId"], _count: { _all: true } });
    expect(groups).toEqual([{ storeId: a.id, _count: { _all: 2 } }]);
  });

  it("rejects a foreign storeId in where", async () => {
    const [a, b] = await makeStores(2);
    const db = scopedDb(a.id);
    await expect(db.category.findMany({ where: { storeId: b.id } })).rejects.toThrow(StoreScopeError);
    await expect(db.category.count({ where: { storeId: b.id } })).rejects.toThrow(StoreScopeError);
    await expect(db.category.findFirst({ where: { storeId: { in: [a.id, b.id] } } })).rejects.toThrow(StoreScopeError);
    await expect(db.category.updateMany({ where: { storeId: b.id }, data: { nameAr: "x" } })).rejects.toThrow(
      StoreScopeError,
    );
    await expect(db.category.deleteMany({ where: { storeId: b.id } })).rejects.toThrow(StoreScopeError);
    // The scope's own storeId is accepted.
    expect(await db.category.count({ where: { storeId: a.id } })).toBe(0);
  });
});

describe("scopedDb: writes", () => {
  it("update by id on another store's row fails without touching it", async () => {
    const [a, b] = await makeStores(2);
    const own = await scopedDb(a.id).category.create({ data: { nameAr: "own", sortOrder: 0 } });
    const foreign = await scopedDb(b.id).category.create({ data: { nameAr: "foreign", sortOrder: 0 } });
    await expect(scopedDb(a.id).category.update({ where: { id: foreign.id }, data: { nameAr: "x" } })).rejects.toThrow();
    expect((await unscopedDb.category.findUniqueOrThrow({ where: { id: foreign.id } })).nameAr).toBe("foreign");
    const updated = await scopedDb(a.id).category.update({ where: { id: own.id }, data: { nameAr: "renamed" } });
    expect(updated.nameAr).toBe("renamed");
    await scopedDb(a.id).category.delete({ where: { id: own.id } });
    expect(await unscopedDb.category.count()).toBe(1);
  });

  it("rejects storeId changes in update, updateMany and upsert.update", async () => {
    const [a, b] = await makeStores(2);
    const own = await scopedDb(a.id).category.create({ data: { nameAr: "own", sortOrder: 0 } });
    const db = scopedDb(a.id);
    await expect(db.category.update({ where: { id: own.id }, data: { storeId: b.id } })).rejects.toThrow(
      StoreScopeError,
    );
    await expect(db.category.updateMany({ data: { storeId: b.id } })).rejects.toThrow(StoreScopeError);
    await expect(db.category.updateManyAndReturn({ data: { storeId: b.id } })).rejects.toThrow(StoreScopeError);
    await expect(
      db.category.upsert({
        where: { id: own.id },
        create: { nameAr: "n", sortOrder: 0 },
        update: { storeId: b.id },
      }),
    ).rejects.toThrow(StoreScopeError);
    await expect(
      db.category.update({ where: { id: own.id }, data: { store: { connect: { id: b.id } } } }),
    ).rejects.toThrow(StoreScopeError);
    expect((await unscopedDb.category.findUniqueOrThrow({ where: { id: own.id } })).storeId).toBe(a.id);
  });

  it("rejects connecting to a store through the relation field on create", async () => {
    const [a, b] = await makeStores(2);
    await expect(
      scopedDb(a.id).category.create({
        // Cast: the ScopedDb type only offers storeId-style input; this checks the runtime guard.
        data: { nameAr: "x", sortOrder: 0, store: { connect: { id: b.id } } } as never,
      }),
    ).rejects.toThrow(StoreScopeError);
    expect(await unscopedDb.category.count()).toBe(0);
  });

  it("updateMany, updateManyAndReturn and deleteMany only affect the scoped store", async () => {
    const [a, b] = await makeStores(2);
    await scopedDb(a.id).category.create({ data: { nameAr: "a", sortOrder: 0 } });
    await scopedDb(b.id).category.create({ data: { nameAr: "b", sortOrder: 0 } });
    expect((await scopedDb(a.id).category.updateMany({ data: { sortOrder: 5 } })).count).toBe(1);
    const returned = await scopedDb(a.id).category.updateManyAndReturn({ data: { sortOrder: 6 } });
    expect(returned.map((r) => r.storeId)).toEqual([a.id]);
    expect((await scopedDb(a.id).category.deleteMany()).count).toBe(1);
    const left = await unscopedDb.category.findMany();
    expect(left.map((r) => [r.storeId, r.sortOrder])).toEqual([[b.id, 0]]);
  });

  it("upsert scopes where and create, and never touches another store's row", async () => {
    const [a, b] = await makeStores(2);
    const foreign = await scopedDb(b.id).category.create({ data: { nameAr: "foreign", sortOrder: 0 } });
    const created = await scopedDb(a.id).category.upsert({
      where: { id: foreign.id },
      create: { nameAr: "new", sortOrder: 0 },
      update: { nameAr: "hijacked" },
    });
    expect(created.storeId).toBe(a.id);
    expect(created.id).not.toBe(foreign.id);
    expect((await unscopedDb.category.findUniqueOrThrow({ where: { id: foreign.id } })).nameAr).toBe("foreign");
    const updated = await scopedDb(a.id).category.upsert({
      where: { id: created.id },
      create: { nameAr: "unused", sortOrder: 0 },
      update: { nameAr: "updated" },
    });
    expect(updated.nameAr).toBe("updated");
    await expect(
      scopedDb(a.id).category.upsert({
        where: { id: "missing" },
        create: { nameAr: "x", sortOrder: 0, storeId: b.id },
        update: {},
      }),
    ).rejects.toThrow(StoreScopeError);
  });

  it("createMany and createManyAndReturn set storeId per row and reject a foreign storeId", async () => {
    const [a, b] = await makeStores(2);
    const res = await scopedDb(a.id).category.createMany({
      data: [{ nameAr: "1", sortOrder: 0 }, { nameAr: "2", sortOrder: 0, storeId: a.id }],
    });
    expect(res.count).toBe(2);
    const rows = await scopedDb(a.id).category.createManyAndReturn({ data: { nameAr: "3", sortOrder: 0 } });
    expect(rows.map((r) => r.storeId)).toEqual([a.id]);
    expect(await unscopedDb.category.count({ where: { storeId: a.id } })).toBe(3);
    await expect(
      scopedDb(a.id).category.createMany({ data: [{ nameAr: "ok", sortOrder: 0 }, { nameAr: "x", sortOrder: 0, storeId: b.id }] }),
    ).rejects.toThrow(StoreScopeError);
    await expect(
      scopedDb(a.id).category.createManyAndReturn({ data: [{ nameAr: "x", sortOrder: 0, storeId: b.id }] }),
    ).rejects.toThrow(StoreScopeError);
    expect(await unscopedDb.category.count()).toBe(3);
  });
});

describe("scopedDb: transactions", () => {
  it("stays scoped and inside the transaction in interactive transactions", async () => {
    const [a, b] = await makeStores(2);
    const foreign = await scopedDb(b.id).category.create({ data: { nameAr: "foreign", sortOrder: 0 } });
    await scopedDb(a.id).$transaction(async (tx) => {
      const own = await tx.category.create({ data: { nameAr: "in-tx", sortOrder: 0 } });
      expect(own.storeId).toBe(a.id);
      // Visible only inside the uncommitted transaction: proves findUnique ran on the tx connection.
      expect((await tx.category.findUnique({ where: { id: own.id } }))?.id).toBe(own.id);
      expect(await tx.category.findUnique({ where: { id: foreign.id } })).toBeNull();
      expect(await unscopedDb.category.findUnique({ where: { id: own.id } })).toBeNull();
    });
    expect(await unscopedDb.category.count({ where: { storeId: a.id } })).toBe(1);
  });

  it("scopes operations in batch transactions", async () => {
    const [a, b] = await makeStores(2);
    await scopedDb(b.id).category.create({ data: { nameAr: "foreign", sortOrder: 0 } });
    const db = scopedDb(a.id);
    const [created, all] = await db.$transaction([
      db.category.create({ data: { nameAr: "own", sortOrder: 0 } }),
      db.category.findMany(),
    ]);
    expect(created.storeId).toBe(a.id);
    expect(all.map((r) => r.storeId)).toEqual([a.id]);
  });
});

/** Bypass the ScopedDb type to call members it deliberately omits; the runtime guard must still throw. */
function untyped(db: unknown): Record<string, Record<string, (args?: unknown) => Promise<unknown>>> {
  return db as Record<string, Record<string, (args?: unknown) => Promise<unknown>>>;
}

describe("scopedDb: confinement of non-scoped models and raw SQL", () => {
  it("rejects Store, User, Session, AuditLog and AttributeDefinition access", async () => {
    const [a, b] = await makeStores(2);
    const db = untyped(scopedDb(a.id));
    await expect(db.store.findUnique({ where: { id: b.id }, include: { orders: true } })).rejects.toThrow(
      StoreScopeError,
    );
    await expect(db.store.update({ where: { id: b.id }, data: { products: { deleteMany: {} } } })).rejects.toThrow(
      StoreScopeError,
    );
    await expect(db.store.count()).rejects.toThrow(StoreScopeError);
    await expect(db.user.findMany()).rejects.toThrow(StoreScopeError);
    await expect(db.session.deleteMany()).rejects.toThrow(StoreScopeError);
    await expect(db.auditLog.findMany()).rejects.toThrow(StoreScopeError);
    await expect(db.attributeDefinition.findMany()).rejects.toThrow(StoreScopeError);
    expect((await unscopedDb.store.findUniqueOrThrow({ where: { id: b.id } })).id).toBe(b.id);
  });

  it("rejects raw SQL", async () => {
    const [a] = await makeStores(1);
    const db = scopedDb(a.id) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    await expect(db.$queryRaw`SELECT 1`).rejects.toThrow(StoreScopeError);
    await expect(db.$executeRaw`SELECT 1`).rejects.toThrow(StoreScopeError);
    await expect(db.$queryRawUnsafe("SELECT 1")).rejects.toThrow(StoreScopeError);
    await expect(db.$executeRawUnsafe('DELETE FROM "Category"')).rejects.toThrow(StoreScopeError);
  });

  it("allows scalar reads of reference models", async () => {
    const [a] = await makeStores(1);
    const db = scopedDb(a.id);
    expect(await db.productType.count()).toBe(7);
    expect((await db.currency.findUniqueOrThrow({ where: { code: "SYP" } })).code).toBe("SYP");
    const syria = await db.country.findFirstOrThrow({ where: { isoCode: "SY" }, select: { id: true } });
    expect(await db.city.count({ where: { countryId: syria.id, OR: [{ enabled: true }] } })).toBe(14);
    expect((await db.plan.findMany({ orderBy: { key: "asc" } })).length).toBeGreaterThan(0);
    expect((await db.addOn.groupBy({ by: ["featureKey"], _count: { _all: true } })).length).toBe(5);
    expect((await db.platformSetting.aggregate({ _count: { _all: true } }))._count._all).toBe(1);
  });

  it("rejects relation access from reference models (it would reach every store's rows)", async () => {
    const [a, b] = await makeStores(2);
    const pt = await unscopedDb.productType.findFirstOrThrow();
    await scopedDb(b.id).product.create({ data: { productTypeId: pt.id, nameAr: "foreign", priceMinor: 1 } });
    const db = untyped(scopedDb(a.id));
    await expect(db.productType.findMany({ include: { products: true } })).rejects.toThrow(StoreScopeError);
    await expect(db.productType.findMany({ select: { products: true } })).rejects.toThrow(StoreScopeError);
    await expect(db.productType.findMany({ select: { _count: true } })).rejects.toThrow(StoreScopeError);
    await expect(db.currency.findMany({ where: { stores: { some: { id: b.id } } } })).rejects.toThrow(StoreScopeError);
    await expect(db.city.findMany({ where: { AND: [{ orders: { some: {} } }] } })).rejects.toThrow(StoreScopeError);
    await expect(db.plan.findMany({ orderBy: { stores: { _count: "desc" } } })).rejects.toThrow(StoreScopeError);
  });

  it("rejects writes to reference models", async () => {
    const [a] = await makeStores(1);
    const db = untyped(scopedDb(a.id));
    await expect(db.currency.updateMany({ data: { enabled: false } })).rejects.toThrow(StoreScopeError);
    await expect(db.productType.create({ data: { key: "x", nameAr: "x", nameEn: "x" } })).rejects.toThrow(
      StoreScopeError,
    );
    await expect(db.city.deleteMany()).rejects.toThrow(StoreScopeError);
    await expect(
      db.platformSetting.upsert({ where: { key: "k" }, create: { key: "k", value: 1 }, update: { value: 1 } }),
    ).rejects.toThrow(StoreScopeError);
    expect(await unscopedDb.currency.count({ where: { enabled: false } })).toBe(0);
  });
});

type IsolationCase = {
  model: "product" | "order" | "offer" | "storeFeature";
  /** Create a row owned by `storeId` with valid required fields; returns its id. */
  create: (storeId: string) => Promise<string>;
  update: Record<string, unknown>;
  /** A column whose value must survive the attempted cross-store update. */
  field: string;
};

const ISOLATION_CASES: IsolationCase[] = [
  {
    model: "product",
    create: async (storeId) => {
      const pt = await unscopedDb.productType.findFirstOrThrow();
      const row = await scopedDb(storeId).product.create({
        data: { productTypeId: pt.id, nameAr: "حذاء", priceMinor: 5000 },
      });
      return row.id;
    },
    update: { nameAr: "hijacked" },
    field: "nameAr",
  },
  {
    model: "order",
    create: async (storeId) => {
      const db = scopedDb(storeId);
      const method = await db.deliveryMethod.create({ data: { type: "pickup", nameAr: "استلام" } });
      const currency = await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } });
      const row = await db.order.create({
        data: {
          orderNumber: 1001,
          customerName: "زبون",
          customerPhone: "+963900000000",
          deliveryMethodId: method.id,
          subtotalMinor: 5000,
          totalMinor: 5000,
          currencyId: currency.id,
        },
      });
      return row.id;
    },
    update: { customerName: "hijacked" },
    field: "customerName",
  },
  {
    model: "offer",
    create: async (storeId) => {
      const row = await scopedDb(storeId).offer.create({
        data: { nameAr: "عرض", type: "percentage", value: 10, target: "all_products", startsAt: new Date() },
      });
      return row.id;
    },
    update: { nameAr: "hijacked" },
    field: "nameAr",
  },
  {
    model: "storeFeature",
    create: async (storeId) => {
      const row = await scopedDb(storeId).storeFeature.create({ data: { featureKey: "offers" } });
      return row.id;
    },
    update: { featureKey: "hijacked" },
    field: "featureKey",
  },
];

describe("scopedDb: store A cannot read or modify store B's products, orders, offers or settings", () => {
  it.each(ISOLATION_CASES)("$model", async ({ model, create, update, field }) => {
    const [a, b] = await makeStores(2);
    const id = await create(b.id);
    const before = await untyped(unscopedDb)[model].findUniqueOrThrow({ where: { id } });
    const dbA = untyped(scopedDb(a.id));
    expect(await dbA[model].findMany()).toEqual([]);
    expect(await dbA[model].findUnique({ where: { id } })).toBeNull();
    expect(await dbA[model].count()).toBe(0);
    expect(await dbA[model].updateMany({ where: { id }, data: update })).toEqual({ count: 0 });
    await expect(dbA[model].update({ where: { id }, data: update })).rejects.toThrow();
    await expect(dbA[model].delete({ where: { id } })).rejects.toThrow();
    expect(await dbA[model].deleteMany({ where: { id } })).toEqual({ count: 0 });
    const after = (await untyped(unscopedDb)[model].findUniqueOrThrow({ where: { id } })) as Record<string, unknown>;
    expect(after).toEqual(before);
    expect(after[field]).toBe((before as Record<string, unknown>)[field]);
    // Store B still sees its own row.
    expect(await untyped(scopedDb(b.id))[model].count()).toBe(1);
  });
});

describe("STORE_SCOPED_MODELS", () => {
  it("lists exactly the models with a required storeId column", () => {
    const schema = readFileSync(new URL("../../../prisma/schema.prisma", import.meta.url), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .filter(([, , body]) => /^\s+storeId\s+String\s*$/m.test(body))
      .map(([, name]) => name)
      .sort();
    expect([...STORE_SCOPED_MODELS].sort()).toEqual(models);
  });
});
