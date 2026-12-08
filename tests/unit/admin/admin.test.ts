import { beforeEach, describe, expect, it } from "vitest";
import { listAccounts, setAccountActive } from "@/server/admin/accounts";
import { changeStorePlan, getAdminStore, getPlatformOverview, listStores, reactivateStore, setStoreAddOn, suspendStore } from "@/server/admin/stores";
import { login } from "@/server/auth/login";
import { createSession } from "@/server/auth/session";
import { hashPassword } from "@/server/auth/password";
import { unscopedDb } from "@/server/db/client";
import { getStaffLimit, hasFeature } from "@/server/features/features";
import { toLocalInput } from "@/server/lib/datetime";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { getStorefrontStore } from "@/server/stores/lookup";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

async function setup() {
  const [s, other] = await makeStores(2);
  const admin = await unscopedDb.user.create({ data: { name: "Admin", email: "admin@x.test", passwordHash: "x", platformRole: "admin" } });
  const support = await unscopedDb.user.create({ data: { name: "Support", email: "support@x.test", passwordHash: "x", platformRole: "support" } });
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
  return { s, other, admin, support, owner };
}

describe("stores", () => {
  it("suspends with a reason and reactivates; the storefront follows; support cannot", async () => {
    const o = await setup();
    await expect(suspendStore(o.support.id, o.s.id, "مخالفة")).rejects.toMatchObject({ code: "forbidden" });
    await expect(suspendStore(o.admin.id, o.s.id, " ")).rejects.toMatchObject({ code: "reason_required" });
    await suspendStore(o.admin.id, o.s.id, "شكاوى متكررة");
    expect((await getStorefrontStore(o.s.slug)).state).toBe("unavailable");
    expect((await unscopedDb.store.findUniqueOrThrow({ where: { id: o.s.id } })).suspendedReason).toBe("شكاوى متكررة");
    await expect(suspendStore(o.admin.id, o.s.id, "مرة ثانية")).rejects.toMatchObject({ code: "invalid_transition" });
    await reactivateStore(o.admin.id, o.s.id);
    expect((await getStorefrontStore(o.s.slug)).state).toBe("active");
    expect(await unscopedDb.auditLog.count({ where: { storeId: o.s.id, action: { in: ["store.suspended", "store.reactivated"] } } })).toBe(2);
  });

  it("add-ons turn features on, expire, and turn off", async () => {
    const o = await setup();
    expect(await getStaffLimit(o.s.id)).toBe(1);
    await setStoreAddOn(o.admin.id, o.s.id, { featureKey: "extra_staff_accounts", enabled: true });
    expect(await getStaffLimit(o.s.id)).toBe(5);
    expect(await hasFeature(o.other.id, "extra_staff_accounts")).toBe(false);
    await setStoreAddOn(o.admin.id, o.s.id, { featureKey: "extra_staff_accounts", enabled: false });
    expect(await getStaffLimit(o.s.id)).toBe(1);
    const tomorrow = toLocalInput(new Date(Date.now() + 24 * 3600_000));
    await setStoreAddOn(o.admin.id, o.s.id, { featureKey: "remove_matjari_branding", enabled: true, expiresAt: tomorrow });
    expect(await hasFeature(o.s.id, "remove_matjari_branding")).toBe(true);
    expect(await hasFeature(o.s.id, "remove_matjari_branding", new Date(Date.now() + 2 * 24 * 3600_000))).toBe(false);
    await expect(setStoreAddOn(o.admin.id, o.s.id, { featureKey: "custom_domain", enabled: true, expiresAt: toLocalInput(new Date(Date.now() - 3600_000)) })).rejects.toMatchObject({ code: "date_invalid" });
    await expect(setStoreAddOn(o.admin.id, o.s.id, { featureKey: "nope" as never, enabled: true })).rejects.toMatchObject({ code: "feature_invalid" });
    await expect(setStoreAddOn(o.support.id, o.s.id, { featureKey: "custom_domain", enabled: true })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("changes the plan", async () => {
    const o = await setup();
    const pro = await unscopedDb.plan.create({ data: { key: `pro-${o.s.id}`, nameAr: "احترافي", nameEn: "Pro", features: ["offers", "remove_matjari_branding"], staffLimit: 3 } });
    await changeStorePlan(o.admin.id, o.s.id, pro.id);
    expect(await getStaffLimit(o.s.id)).toBe(3);
    expect(await hasFeature(o.s.id, "remove_matjari_branding")).toBe(true);
    await expect(changeStorePlan(o.admin.id, o.s.id, "nope")).rejects.toMatchObject({ code: "plan_invalid" });
  });

  it("lists, searches and shows stores; overview counts", async () => {
    const o = await setup();
    const detail = await getAdminStore(o.s.id);
    expect(detail!.members).toHaveLength(1);
    expect(detail!.effective).toContain("offers");
    expect((await listStores({ q: o.s.slug })).map((x) => x.id)).toEqual([o.s.id]);
    await suspendStore(o.admin.id, o.other.id, "سبب");
    expect((await listStores({ status: "suspended" })).map((x) => x.id)).toEqual([o.other.id]);
    const ov = await getPlatformOverview();
    expect(ov.counts).toMatchObject({ active: 1, suspended: 1 });
    expect(ov.newThisWeek).toBe(2);
  });
});

describe("accounts", () => {
  it("deactivating signs the user out and blocks login; reactivating allows it again", async () => {
    const o = await setup();
    const user = await unscopedDb.user.update({ where: { id: o.owner }, data: { passwordHash: await hashPassword("secret123"), email: "own@x.test" } });
    await createSession(user.id);
    await setAccountActive(o.admin.id, user.id, false);
    expect(await unscopedDb.session.count({ where: { userId: user.id } })).toBe(0);
    await expect(login({ identifier: "own@x.test", password: "secret123", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_credentials" });
    await setAccountActive(o.admin.id, user.id, true);
    await login({ identifier: "own@x.test", password: "secret123", countryIso: "SY" });
    const listed = (await listAccounts({ q: "own@x.test" }))[0];
    expect(listed.lastLoginAt).not.toBeNull();
    expect(listed.memberships[0].store.id).toBe(o.s.id);
    expect(listed).not.toHaveProperty("passwordHash");
  });

  it("refuses changing yourself, admins, or acting as support", async () => {
    const o = await setup();
    const admin2 = await unscopedDb.user.create({ data: { name: "A2", email: "a2@x.test", passwordHash: "x", platformRole: "admin" } });
    await expect(setAccountActive(o.admin.id, o.admin.id, false)).rejects.toMatchObject({ code: "cannot_change_self" });
    await expect(setAccountActive(o.admin.id, admin2.id, false)).rejects.toMatchObject({ code: "cannot_change_admin" });
    await expect(setAccountActive(o.support.id, o.owner, false)).rejects.toMatchObject({ code: "forbidden" });
  });
});
