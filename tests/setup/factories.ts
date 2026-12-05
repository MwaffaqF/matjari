import { randomUUID } from "node:crypto";
import type { Store } from "@/generated/prisma/client";
import { seed } from "@/prisma/seed";
import { unscopedDb } from "@/server/db/client";

/** Seed reference data (Syria, SYP/USD, default plan) unless it is already present. */
async function ensureReferenceData(): Promise<void> {
  const syria = await unscopedDb.country.findUnique({ where: { isoCode: "SY" } });
  const plan = await unscopedDb.plan.findFirst({ where: { isDefault: true } });
  if (!syria || !plan) await seed(unscopedDb);
}

/**
 * Create `n` active stores, each with its own owner user and owner membership.
 * Slugs, emails and phones are unique on every call, so it is safe to call repeatedly in one test.
 */
export async function makeStores(n: number): Promise<Store[]> {
  await ensureReferenceData();
  const country = await unscopedDb.country.findUniqueOrThrow({ where: { isoCode: "SY" } });
  const currency = await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } });
  const plan = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });

  const stores: Store[] = [];
  for (let i = 0; i < n; i++) {
    const tag = randomUUID().slice(0, 8);
    const owner = await unscopedDb.user.create({
      data: {
        name: `Owner ${tag}`,
        email: `owner-${tag}@example.test`,
        // Not a real hash: factory users never log in.
        passwordHash: "test-only-not-a-hash",
      },
    });
    const store = await unscopedDb.store.create({
      data: {
        slug: `store-${tag}`,
        status: "active",
        nameAr: `متجر ${tag}`,
        businessType: "general",
        countryId: country.id,
        currencyId: currency.id,
        planId: plan.id,
        approvedAt: new Date(),
      },
    });
    await unscopedDb.storeMember.create({ data: { userId: owner.id, storeId: store.id, role: "owner" } });
    stores.push(store);
  }
  return stores;
}

/** Create a product (with optional images) in a store, using the seeded "general" product type. */
export async function makeProduct(storeId: string, opts: { images?: number } = {}) {
  await ensureReferenceData();
  const type = await unscopedDb.productType.findFirstOrThrow({ where: { key: "general" } });
  const product = await unscopedDb.product.create({
    data: { storeId, productTypeId: type.id, nameAr: `منتج ${randomUUID().slice(0, 6)}`, priceMinor: 1000 },
  });
  for (let i = 0; i < (opts.images ?? 0); i++) {
    await unscopedDb.productImage.create({ data: { storeId, productId: product.id, url: `https://img.test/${i}.webp`, sortOrder: i } });
  }
  return product;
}
