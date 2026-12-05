import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { checkStorage } from "@/server/storage/health";
import { isStoreImageUrl, putObject } from "@/server/storage/storage";
import { uploadStoreImage } from "@/server/stores/images";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

describe("storage (memory driver in tests)", () => {
  it("stores under the key and rejects keys outside the layout", async () => {
    const { url } = await putObject("stores/s1/logo/abc.webp", Buffer.from("x"), "image/webp");
    expect(url).toMatch(/stores\/s1\/logo\/abc\.webp$/);
    await expect(putObject("../etc/passwd", Buffer.from("x"), "image/webp")).rejects.toThrow();
    await expect(putObject("stores/s1/other/abc.webp", Buffer.from("x"), "image/webp")).rejects.toThrow();
  });

  it("recognizes only this store's images on the storage host", () => {
    expect(isStoreImageUrl("https://memory.storage.test/stores/s1/logo/abc.webp", "s1")).toBe(true);
    expect(isStoreImageUrl("https://memory.storage.test/stores/s2/logo/abc.webp", "s1")).toBe(false);
    expect(isStoreImageUrl("https://evil.example/stores/s1/logo/abc.webp", "s1")).toBe(false);
    expect(isStoreImageUrl("https://memory.storage.test/stores/s1/logo/abc.webp?x=1", "s1")).toBe(false);
    expect(isStoreImageUrl("javascript:alert(1)", "s1")).toBe(false);
  });

  it("the admin storage check passes", async () => {
    await expect(checkStorage()).resolves.toEqual({ ok: true, driver: "memory" });
  });
});

describe("uploadStoreImage", () => {
  it("stores the image under the caller's store and audits it", async () => {
    const [s] = await makeStores(1);
    const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
    const img = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#1E3A5F" } }).png().toBuffer();
    const { url } = await uploadStoreImage(owner, s.id, "logo", img, "1.2.3.4");
    expect(url).toContain(`/stores/${s.id}/logo/`);
    expect(isStoreImageUrl(url, s.id)).toBe(true);
    expect(await unscopedDb.auditLog.count({ where: { action: "store.image_uploaded", storeId: s.id } })).toBe(1);
  });

  it("rate-limits a store to 30 uploads per 10 minutes", async () => {
    const [s] = await makeStores(1);
    const img = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#000" } }).png().toBuffer();
    for (let i = 0; i < 30; i++) await uploadStoreImage(null as never, s.id, "product", img);
    await expect(uploadStoreImage(null as never, s.id, "product", img)).rejects.toMatchObject({ code: "rate_limited" });
  });
});
