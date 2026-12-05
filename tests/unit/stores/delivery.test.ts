import { beforeEach, describe, expect, it } from "vitest";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { getDeliverySettings, saveDeliveryMethod } from "@/server/stores/delivery";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [s, other] = await makeStores(2);
  const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id, role: "owner" } })).userId;
  const damascus = await unscopedDb.city.findFirstOrThrow({ where: { nameEn: "Damascus" } });
  return { s, other, owner, damascus };
}

describe("saveDeliveryMethod", () => {
  it.each([
    ["5,000", 5000],
    ["٥٠٠٠", 5000],
    ["5000 ل.س", 5000],
    ["SYP 5000", 5000],
    [" 5000 ", 5000],
  ])("parses the SYP fee %s", async (fee, minor) => {
    const { s, owner, damascus } = await setup();
    await saveDeliveryMethod(owner, s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: damascus.id, fee }] });
    const row = await scopedDb(s.id).storeCity.findFirstOrThrow({ where: { cityId: damascus.id } });
    expect(row.feeMinor).toBe(minor);
  });

  it.each(["5,0", "abc", "-100", ""])("rejects the fee %s", async (fee) => {
    const { s, owner, damascus } = await setup();
    await expect(
      saveDeliveryMethod(owner, s.id, { type: "courier", nameAr: "شركة", active: true, cities: [{ cityId: damascus.id, fee }] }),
    ).rejects.toMatchObject({ code: "fee_invalid" });
  });

  it("refuses an unknown city and another store's method id", async () => {
    const { s, other, owner, damascus } = await setup();
    await expect(
      saveDeliveryMethod(owner, s.id, { type: "courier", nameAr: "شركة", active: true, cities: [{ cityId: "nope", fee: "1" }] }),
    ).rejects.toMatchObject({ code: "city_invalid" });
    const theirs = await scopedDb(other.id).deliveryMethod.create({ data: { type: "courier", nameAr: "لهم" } });
    await expect(
      saveDeliveryMethod(owner, s.id, { id: theirs.id, type: "courier", nameAr: "سرقة", active: true, cities: [{ cityId: damascus.id, fee: "1" }] }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect((await unscopedDb.deliveryMethod.findUniqueOrThrow({ where: { id: theirs.id } })).nameAr).toBe("لهم");
  });

  it("updates in place, replaces city fees, and deactivating keeps the row", async () => {
    const { s, owner, damascus } = await setup();
    const { id } = await saveDeliveryMethod(owner, s.id, { type: "store_delivery", nameAr: "توصيل", active: true, cities: [{ cityId: damascus.id, fee: "5000" }] });
    await saveDeliveryMethod(owner, s.id, { id, type: "store_delivery", nameAr: "توصيل", active: false, cities: [] });
    const data = await getDeliverySettings(s.id);
    expect(data.methods).toHaveLength(1);
    expect(data.methods[0].active).toBe(false);
    expect(data.methods[0].cities).toEqual([]);
    expect(data.cities.length).toBe(14);
  });

  it("pickup never stores city fees", async () => {
    const { s, owner, damascus } = await setup();
    await saveDeliveryMethod(owner, s.id, { type: "pickup", nameAr: "استلام", active: true, cities: [{ cityId: damascus.id, fee: "5000" }] });
    expect(await scopedDb(s.id).storeCity.count()).toBe(0);
  });
});
