import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { getEffectiveFeatures, getStaffLimit, hasFeature } from "@/server/features/features";
import { recordAudit } from "@/server/audit/audit";
import { makeStores } from "../setup/factories";
import { truncateAll } from "../setup/db";

beforeEach(async () => {
  await truncateAll();
});

async function makeAdmin() {
  return unscopedDb.user.create({
    data: { name: "Admin", email: `a-${Math.random()}@x.test`, passwordHash: "x", platformRole: "admin" },
  });
}

describe("features", () => {
  it("default plan gives offers and store_info_page only", async () => {
    const [s] = await makeStores(1);
    expect([...(await getEffectiveFeatures(s.id))].sort()).toEqual(["offers", "store_info_page"]);
    expect(await hasFeature(s.id, "remove_matjari_branding")).toBe(false);
    expect(await getStaffLimit(s.id)).toBe(1);
  });

  it("add-ons count until they expire", async () => {
    const [s] = await makeStores(1);
    const admin = await makeAdmin();
    await unscopedDb.storeFeature.create({
      data: { storeId: s.id, featureKey: "remove_matjari_branding", enabled: true, enabledById: admin.id, enabledAt: new Date(), expiresAt: new Date("2027-01-01") },
    });
    expect(await hasFeature(s.id, "remove_matjari_branding", new Date("2026-12-31"))).toBe(true);
    expect(await hasFeature(s.id, "remove_matjari_branding", new Date("2027-01-02"))).toBe(false);
  });

  it("a non-expiring add-on counts, a disabled row does not", async () => {
    const [s] = await makeStores(1);
    const admin = await makeAdmin();
    const base = { storeId: s.id, enabledById: admin.id, enabledAt: new Date() };
    await unscopedDb.storeFeature.create({ data: { ...base, featureKey: "custom_domain", enabled: true } });
    await unscopedDb.storeFeature.create({ data: { ...base, featureKey: "advanced_analytics", enabled: false } });
    expect(await hasFeature(s.id, "custom_domain")).toBe(true);
    expect(await hasFeature(s.id, "advanced_analytics")).toBe(false);
  });

  it("ignores unknown plan feature strings", async () => {
    const [s] = await makeStores(1);
    const plan = await unscopedDb.plan.create({
      data: { key: "weird", nameAr: "x", nameEn: "x", features: ["offers", "time_travel"], staffLimit: 3 },
    });
    await unscopedDb.store.update({ where: { id: s.id }, data: { planId: plan.id } });
    expect([...(await getEffectiveFeatures(s.id))]).toEqual(["offers"]);
    expect(await getStaffLimit(s.id)).toBe(3);
  });
});

describe("recordAudit", () => {
  it("stores a salted hash of the ip, never the raw ip", async () => {
    const [s] = await makeStores(1);
    await recordAudit({ actorId: null, storeId: s.id, action: "x.y", targetType: "Store", targetId: s.id, after: { a: 1 }, ip: "203.0.113.9" });
    const row = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "x.y" } });
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain("203.0.113.9");
    expect(row.after).toEqual({ a: 1 });
  });

  it("leaves ipHash null without an ip", async () => {
    await recordAudit({ actorId: null, action: "x.z", targetType: "Store" });
    expect((await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "x.z" } })).ipHash).toBeNull();
  });
});
