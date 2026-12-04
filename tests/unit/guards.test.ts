import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resolveStoreAccess } from "@/server/auth/guards";
import { makeStores } from "../setup/factories";
import { truncateAll } from "../setup/db";

beforeEach(async () => {
  await truncateAll();
});

async function ownerOf(storeId: string) {
  const m = await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId, role: "owner" }, include: { user: true } });
  return m.user;
}

describe("resolveStoreAccess", () => {
  it("returns no_store for a user without membership", async () => {
    const u = await unscopedDb.user.create({ data: { name: "n", email: "n@x.test", passwordHash: "x" } });
    expect(await resolveStoreAccess(u)).toEqual({ kind: "no_store" });
  });

  it("returns inactive for a pending store", async () => {
    const [s] = await makeStores(1);
    await unscopedDb.store.update({ where: { id: s.id }, data: { status: "pending" } });
    const r = await resolveStoreAccess(await ownerOf(s.id));
    expect(r.kind).toBe("inactive");
  });

  it("returns ok with member and store for an active store", async () => {
    const [s] = await makeStores(1);
    const r = await resolveStoreAccess(await ownerOf(s.id));
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.store.id).toBe(s.id);
      expect(r.member.role).toBe("owner");
    }
  });

  it("honours the preferred store only if the user is a member", async () => {
    const [a, b] = await makeStores(2);
    const user = await ownerOf(a.id);
    await unscopedDb.storeMember.create({ data: { userId: user.id, storeId: b.id, role: "staff" } });
    const pick = async (id?: string) => {
      const r = await resolveStoreAccess(user, id);
      return r.kind === "ok" ? r.store.id : r.kind;
    };
    expect(await pick(b.id)).toBe(b.id);
    const [c] = await makeStores(1);
    expect(await pick(c.id)).toBe(a.id);
    expect(await pick("missing")).toBe(a.id);
  });

  it("filters by role", async () => {
    const [s] = await makeStores(1);
    const staff = await unscopedDb.user.create({ data: { name: "st", email: "st@x.test", passwordHash: "x" } });
    await unscopedDb.storeMember.create({ data: { userId: staff.id, storeId: s.id, role: "staff" } });
    expect((await resolveStoreAccess(staff, undefined, ["owner"])).kind).toBe("forbidden_role");
    expect((await resolveStoreAccess(staff, undefined, ["owner", "staff"])).kind).toBe("ok");
  });
});
