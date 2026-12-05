import { beforeEach, describe, expect, it } from "vitest";
import { checkSlugAvailability } from "@/server/stores/slug-availability";
import { getOwnedStore } from "@/server/stores/owner";
import { unscopedDb } from "@/server/db/client";
import { makeStores } from "../../setup/factories";
import { truncateAll } from "../../setup/db";

beforeEach(async () => {
  await truncateAll();
});

describe("checkSlugAvailability", () => {
  it("reports invalid slugs with the reason", async () => {
    expect(await checkSlugAvailability("ab")).toEqual({ status: "invalid", reason: "length" });
    expect(await checkSlugAvailability("bad slug")).toEqual({ status: "invalid", reason: "format" });
    expect(await checkSlugAvailability("admin")).toEqual({ status: "invalid", reason: "reserved" });
  });

  it("normalizes and reports a free slug as available", async () => {
    expect(await checkSlugAvailability("  Shoes-Ali ")).toEqual({ status: "available", slug: "shoes-ali" });
  });

  it("reports a used slug as taken, except to its own store", async () => {
    const [store] = await makeStores(1);
    expect(await checkSlugAvailability(store.slug)).toEqual({ status: "taken", slug: store.slug });
    expect(await checkSlugAvailability(store.slug.toUpperCase())).toEqual({ status: "taken", slug: store.slug });
    expect(await checkSlugAvailability(store.slug, store.id)).toEqual({ status: "available", slug: store.slug });
    const [other] = await makeStores(1);
    expect(await checkSlugAvailability(store.slug, other.id)).toEqual({ status: "taken", slug: store.slug });
  });
});

describe("getOwnedStore", () => {
  it("returns null without a store and the owned store otherwise", async () => {
    const user = await unscopedDb.user.create({ data: { name: "n", email: "n@x.test", passwordHash: "x" } });
    expect(await getOwnedStore(user.id)).toBeNull();
    const [store] = await makeStores(1);
    const owner = await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: store.id } });
    expect((await getOwnedStore(owner.userId))?.id).toBe(store.id);
  });

  it("ignores staff memberships", async () => {
    const [store] = await makeStores(1);
    const staff = await unscopedDb.user.create({ data: { name: "s", email: "s@x.test", passwordHash: "x" } });
    await unscopedDb.storeMember.create({ data: { userId: staff.id, storeId: store.id, role: "staff" } });
    expect(await getOwnedStore(staff.id)).toBeNull();
  });
});
