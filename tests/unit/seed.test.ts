import { describe, expect, it, beforeEach, vi } from "vitest";
import { seed, seedAdminCredentials, seedDatabaseUrl } from "@/prisma/seed";
import { unscopedDb } from "@/server/db/client";
import { truncateAll } from "../setup/db";

beforeEach(async () => {
  await truncateAll();
});

describe("seed", () => {
  it("seeds currencies, Syria, governorates, default plan, product types and an admin", async () => {
    await seed(unscopedDb);
    const codes = (await unscopedDb.currency.findMany()).map((c) => c.code).sort();
    expect(codes).toEqual(["SYP", "USD"]);
    const syria = await unscopedDb.country.findUniqueOrThrow({
      where: { isoCode: "SY" },
      include: { currencies: true },
    });
    expect(syria.phoneCode).toBe("963");
    expect(syria.currencies.map((c) => c.code).sort()).toEqual(["SYP", "USD"]);
    expect(await unscopedDb.city.count({ where: { countryId: syria.id } })).toBe(14);
    expect(await unscopedDb.city.findFirst({ where: { nameAr: "دمشق", nameEn: "Damascus" } })).not.toBeNull();
    const plan = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });
    expect(plan.staffLimit).toBe(1);
    expect(plan.features.sort()).toEqual(["offers", "store_info_page"]);
    expect((await unscopedDb.productType.findMany()).map((t) => t.nameEn).sort()).toEqual([
      "Accessories",
      "Clothing",
      "Cosmetics",
      "Electronics",
      "Food & Groceries",
      "General",
      "Shoes",
    ]);
    expect(await unscopedDb.user.count({ where: { platformRole: "admin" } })).toBe(1);
  });

  it("is idempotent", async () => {
    await seed(unscopedDb);
    await seed(unscopedDb);
    expect(await unscopedDb.city.count()).toBe(14);
    expect(await unscopedDb.user.count()).toBe(1);
    expect(await unscopedDb.attributeDefinition.count()).toBe(15);
  });

  it("seeds stable product type keys, add-ons and the support setting", async () => {
    await seed(unscopedDb);
    expect((await unscopedDb.productType.findMany()).map((t) => t.key).sort()).toEqual([
      "accessories", "clothing", "electronics", "food", "cosmetics", "general", "shoes",
    ].sort());
    expect((await unscopedDb.addOn.findMany()).map((a) => a.featureKey).sort()).toEqual([
      "advanced_analytics", "custom_domain", "extra_staff_accounts", "remove_matjari_branding", "whatsapp_order_notifications",
    ]);
    expect((await unscopedDb.platformSetting.findUniqueOrThrow({ where: { key: "supportWhatsapp" } })).value).toBe("");
  });

  it("stores an Argon2id hash for the admin", async () => {
    await seed(unscopedDb);
    const admin = await unscopedDb.user.findFirstOrThrow({ where: { platformRole: "admin" } });
    expect(admin.passwordHash.startsWith("$argon2id$")).toBe(true);
  });

  it("throws a clear error when admin env vars are missing", async () => {
    const saved = process.env.SEED_ADMIN_EMAIL;
    delete process.env.SEED_ADMIN_EMAIL;
    try {
      await expect(seed(unscopedDb)).rejects.toThrow(/SEED_ADMIN_EMAIL/);
    } finally {
      process.env.SEED_ADMIN_EMAIL = saved;
    }
  });

  it("creates the admin with a forced first-login password change", async () => {
    await seed(unscopedDb);
    const admin = await unscopedDb.user.findFirstOrThrow({ where: { platformRole: "admin" } });
    expect(admin.mustChangePassword).toBe(true);
  });

  it("stores the admin email lowercased so login finds it", async () => {
    const saved = process.env.SEED_ADMIN_EMAIL;
    process.env.SEED_ADMIN_EMAIL = "  Admin@Matjari.LOCALHOST ";
    try {
      await seed(unscopedDb);
    } finally {
      process.env.SEED_ADMIN_EMAIL = saved;
    }
    const admin = await unscopedDb.user.findFirstOrThrow({ where: { platformRole: "admin" } });
    expect(admin.email).toBe("admin@matjari.localhost");
  });

  it("keeps an existing admin's password on re-seed", async () => {
    await seed(unscopedDb);
    const first = await unscopedDb.user.findFirstOrThrow({ where: { platformRole: "admin" } });
    await seed(unscopedDb);
    const second = await unscopedDb.user.findFirstOrThrow({ where: { platformRole: "admin" } });
    expect(second.passwordHash).toBe(first.passwordHash);
  });

  it("does not promote an existing non-admin user with the seed email, and warns", async () => {
    for (const platformRole of ["none", "support"] as const) {
      await truncateAll();
      await unscopedDb.user.create({
        data: { name: "Owner", email: "admin@matjari.localhost", passwordHash: "x", platformRole },
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await seed(unscopedDb);
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(/SEED_ADMIN_EMAIL.*not a platform admin.*not promoted/));
      } finally {
        warn.mockRestore();
      }
      const user = await unscopedDb.user.findUniqueOrThrow({ where: { email: "admin@matjari.localhost" } });
      expect(user.platformRole).toBe(platformRole);
      expect(user.passwordHash).toBe("x");
      expect(await unscopedDb.user.count({ where: { platformRole: "admin" } })).toBe(0);
    }
  });

  it("leaves an existing admin as it is without warning", async () => {
    await seed(unscopedDb);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await seed(unscopedDb);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
    expect(await unscopedDb.user.count({ where: { platformRole: "admin" } })).toBe(1);
  });
});

describe("seedDatabaseUrl", () => {
  it("uses the same database as migrations: DIRECT_URL when set, else DATABASE_URL", () => {
    expect(seedDatabaseUrl({ DATABASE_URL: "postgres://pooled", DIRECT_URL: "postgres://direct" })).toBe("postgres://direct");
    expect(seedDatabaseUrl({ DATABASE_URL: "postgres://pooled", DIRECT_URL: " " })).toBe("postgres://pooled");
    expect(seedDatabaseUrl({ DATABASE_URL: "postgres://pooled" })).toBe("postgres://pooled");
    expect(() => seedDatabaseUrl({})).toThrow(/DATABASE_URL/);
  });
});

describe("seedAdminCredentials", () => {
  const ok = { SEED_ADMIN_EMAIL: "admin@example.test", SEED_ADMIN_PASSWORD: "long-enough", NODE_ENV: "test" };

  it("lowercases and trims the email", () => {
    expect(seedAdminCredentials({ ...ok, SEED_ADMIN_EMAIL: " Admin@Example.TEST " })).toEqual({
      email: "admin@example.test",
      password: "long-enough",
    });
  });

  it("rejects an invalid email", () => {
    expect(() => seedAdminCredentials({ ...ok, SEED_ADMIN_EMAIL: "not-an-email" })).toThrow(/SEED_ADMIN_EMAIL/);
  });

  it("requires a password of at least 8 characters", () => {
    expect(() => seedAdminCredentials({ ...ok, SEED_ADMIN_PASSWORD: "1234567" })).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(seedAdminCredentials({ ...ok, SEED_ADMIN_PASSWORD: "12345678" }).password).toBe("12345678");
  });

  it("refuses the example password in production only", () => {
    const example = { ...ok, SEED_ADMIN_PASSWORD: "change-me-please" };
    expect(() => seedAdminCredentials({ ...example, NODE_ENV: "production" })).toThrow(/SEED_ADMIN_PASSWORD/);
    expect(seedAdminCredentials(example).password).toBe("change-me-please");
  });

  it("refuses the example password in a Vercel build, where NODE_ENV may not be production yet", () => {
    const example = { ...ok, SEED_ADMIN_PASSWORD: "change-me-please" };
    expect(() => seedAdminCredentials({ ...example, VERCEL: "1" })).toThrow(/SEED_ADMIN_PASSWORD/);
  });

  it("requires both variables", () => {
    expect(() => seedAdminCredentials({ ...ok, SEED_ADMIN_EMAIL: undefined })).toThrow(/SEED_ADMIN_EMAIL/);
    expect(() => seedAdminCredentials({ ...ok, SEED_ADMIN_PASSWORD: undefined })).toThrow(/SEED_ADMIN_PASSWORD/);
  });
});
