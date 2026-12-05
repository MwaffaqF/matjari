import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { getStoreSettings, updateStore } from "@/server/stores/settings";
import { toPublicStore } from "@/server/stores/lookup";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function ownerOf(storeId: string) {
  return (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId, role: "owner" } })).userId;
}

describe("updateStore", () => {
  it("updates allowed fields and audits only the diff with an IP hash", async () => {
    const [s] = await makeStores(1);
    await updateStore(await ownerOf(s.id), s.id, { descriptionAr: "أحذية بجودة عالية", primaryColor: "#1E3A5F" }, "1.2.3.4");
    const got = await getStoreSettings(s.id);
    expect(got.descriptionAr).toBe("أحذية بجودة عالية");
    expect(got.primaryColor).toBe("#1E3A5F");
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "store.settings_updated", storeId: s.id } });
    expect(log.after).toEqual({ descriptionAr: "أحذية بجودة عالية", primaryColor: "#1E3A5F" });
    expect(log.ipHash).not.toBeNull();
  });

  it("rejects slug, status, plan and unknown keys", async () => {
    const [s] = await makeStores(1);
    const owner = await ownerOf(s.id);
    for (const bad of [{ slug: "x" }, { status: "active" }, { planId: "p" }, { currencyId: "c" }, { foo: 1 }]) {
      await expect(updateStore(owner, s.id, bad as never)).rejects.toThrow();
    }
  });

  it("normalizes Syrian phones and social links, and rejects bad ones", async () => {
    const [s] = await makeStores(1);
    const owner = await ownerOf(s.id);
    await updateStore(owner, s.id, { whatsappNumber: "0944 123 456", socialLinks: { instagram: "@shoes.ali", facebook: "" } });
    const got = await getStoreSettings(s.id);
    expect(got.whatsappNumber).toBe("+963944123456");
    expect(got.socialLinks).toEqual({ instagram: "https://instagram.com/shoes.ali" });
    await expect(updateStore(owner, s.id, { contactPhone: "123" })).rejects.toMatchObject({ code: "phone_invalid" });
    await expect(updateStore(owner, s.id, { socialLinks: { instagram: "https://evil.com/x" } })).rejects.toMatchObject({ code: "link_invalid" });
    await expect(updateStore(owner, s.id, { mapUrl: "https://evil.com" })).rejects.toMatchObject({ code: "link_invalid" });
  });

  it("caps services at 12", async () => {
    const [s] = await makeStores(1);
    const services = Array.from({ length: 13 }, (_, i) => ({ ar: `خدمة ${i}` }));
    await expect(updateStore(await ownerOf(s.id), s.id, { services })).rejects.toThrow();
  });

  it("does nothing (and audits nothing) when nothing changed", async () => {
    const [s] = await makeStores(1);
    await updateStore(await ownerOf(s.id), s.id, { nameAr: s.nameAr });
    expect(await unscopedDb.auditLog.count({ where: { action: "store.settings_updated" } })).toBe(0);
  });
});

describe("toPublicStore", () => {
  it("exposes only public fields plus a palette", async () => {
    const [s] = await makeStores(1);
    await unscopedDb.store.update({ where: { id: s.id }, data: { requestNote: "secret note", rejectionReason: "x" } });
    const pub = toPublicStore(await unscopedDb.store.findUniqueOrThrow({ where: { id: s.id } }));
    const keys = Object.keys(pub);
    for (const hidden of ["requestNote", "rejectionReason", "planId", "suspendedReason", "approvedById", "status"]) expect(keys).not.toContain(hidden);
    expect(pub.palette.light.onBrand).toMatch(/^#/);
  });
});
