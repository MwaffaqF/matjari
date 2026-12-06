import { beforeEach, describe, expect, it } from "vitest";
import { login } from "@/server/auth/login";
import { createSession, validateSessionToken } from "@/server/auth/session";
import { unscopedDb } from "@/server/db/client";
import { EXTRA_STAFF_LIMIT, getStaffLimit } from "@/server/features/features";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { addStaff, listStaff, removeStaff } from "@/server/stores/staff";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id, role: "owner" } })).userId;
  return { s, other, owner };
}
async function enableExtraStaff(storeId: string, owner: string) {
  await unscopedDb.storeFeature.create({
    data: { storeId, featureKey: "extra_staff_accounts", enabled: true, enabledById: owner, enabledAt: new Date() },
  });
}

describe("staff accounts", () => {
  it("default plan: owner only; adding staff is refused", async () => {
    const { s, owner } = await setup();
    expect(await getStaffLimit(s.id)).toBe(1);
    await expect(addStaff(owner, s.id, { name: "سامر", identifier: "0933111222", countryIso: "SY" })).rejects.toMatchObject({ code: "limit_reached" });
  });

  it("with the add-on: up to 5 members, new staff get a temporary password and must change it", async () => {
    const { s, owner } = await setup();
    await enableExtraStaff(s.id, owner);
    expect(await getStaffLimit(s.id)).toBe(EXTRA_STAFF_LIMIT);
    const { userId, tempPassword } = await addStaff(owner, s.id, { name: "سامر", identifier: "0933 111 222", countryIso: "SY" }, "1.2.3.4");
    expect(tempPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
    const user = await unscopedDb.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.phone).toBe("+963933111222");
    expect(user.mustChangePassword).toBe(true);
    const signedIn = await login({ identifier: "0933111222", password: tempPassword!, countryIso: "SY" });
    expect(signedIn.user.id).toBe(userId);
    expect(await unscopedDb.auditLog.count({ where: { action: "store.staff_added", storeId: s.id } })).toBe(1);
    for (let i = 0; i < 3; i++) await addStaff(owner, s.id, { name: `م${i}`, identifier: `staff${i}@example.test`, countryIso: "SY" });
    await expect(addStaff(owner, s.id, { name: "زائد", identifier: "extra@example.test", countryIso: "SY" })).rejects.toMatchObject({ code: "limit_reached" });
    const { members, limit } = await listStaff(s.id);
    expect(limit).toBe(5);
    expect(members).toHaveLength(5);
    expect(members[0].role).toBe("owner");
  });

  it("an existing account is added without changing its password; duplicates and platform staff are refused", async () => {
    const { s, other, owner } = await setup();
    await enableExtraStaff(s.id, owner);
    const otherOwner = await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: other.id } });
    const otherUser = await unscopedDb.user.findUniqueOrThrow({ where: { id: otherOwner.userId } });
    const { tempPassword } = await addStaff(owner, s.id, { name: "x", identifier: otherUser.email!, countryIso: "SY" });
    expect(tempPassword).toBeNull();
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: otherUser.id } })).passwordHash).toBe(otherUser.passwordHash);
    await expect(addStaff(owner, s.id, { name: "x", identifier: otherUser.email!, countryIso: "SY" })).rejects.toMatchObject({ code: "already_member" });
    await unscopedDb.user.create({ data: { name: "Support", email: "support@example.test", passwordHash: "x", platformRole: "support" } });
    await expect(addStaff(owner, s.id, { name: "x", identifier: "support@example.test", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_identifier" });
    await expect(addStaff(owner, s.id, { name: "x", identifier: "not an id", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_identifier" });
  });

  it("removing staff signs them out; the owner and other stores' members cannot be removed", async () => {
    const { s, other, owner } = await setup();
    await enableExtraStaff(s.id, owner);
    const { userId } = await addStaff(owner, s.id, { name: "سامر", identifier: "samer@example.test", countryIso: "SY" });
    const { token } = await createSession(userId);
    await removeStaff(owner, s.id, userId);
    expect(await validateSessionToken(token)).toBeNull();
    expect(await unscopedDb.storeMember.count({ where: { storeId: s.id, userId } })).toBe(0);
    await expect(removeStaff(owner, s.id, owner)).rejects.toMatchObject({ code: "cannot_remove_owner" });
    const otherOwner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: other.id } })).userId;
    await expect(removeStaff(owner, s.id, otherOwner)).rejects.toMatchObject({ code: "not_found" });
    expect(await unscopedDb.storeMember.count({ where: { storeId: other.id } })).toBe(1);
  });
});
