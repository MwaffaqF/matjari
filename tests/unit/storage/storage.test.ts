import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { checkStorage } from "@/server/storage/health";
import { memoryHas, putObject } from "@/server/storage/storage";
import { isUploadedStoreImage, uploadStoreImage } from "@/server/stores/images";
import { getStoreSettings, updateStore } from "@/server/stores/settings";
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
    expect(await isUploadedStoreImage(s.id, "logo", url)).toBe(true);
    expect(await isUploadedStoreImage(s.id, "cover", url)).toBe(false);
    expect(await unscopedDb.auditLog.count({ where: { action: "store.image_uploaded", storeId: s.id } })).toBe(1);
  });

  it("rate-limits a store to 30 uploads per 10 minutes", async () => {
    const [s] = await makeStores(1);
    const img = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#000" } }).png().toBuffer();
    for (let i = 0; i < 30; i++) await uploadStoreImage(null as never, s.id, "product", img);
    await expect(uploadStoreImage(null as never, s.id, "product", img)).rejects.toMatchObject({ code: "rate_limited" });
  });
});

describe("saving logo and cover", () => {
  async function setup() {
    const [s, other] = await makeStores(2);
    const owner = (await unscopedDb.storeMember.findFirstOrThrow({ where: { storeId: s.id } })).userId;
    const img = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#4F6B2C" } }).png().toBuffer();
    return { s, other, owner, img };
  }

  it("accepts only images uploaded for this store and kind", async () => {
    const { s, other, owner, img } = await setup();
    const { url } = await uploadStoreImage(owner, s.id, "logo", img);
    const theirs = await uploadStoreImage(owner, other.id, "logo", img);
    for (const bad of [
      `https://attacker.public.blob.vercel-storage.com/stores/${s.id}/logo/a.webp`,
      theirs.url,
      `${url}?x=1`,
      ` ${url}`,
    ]) {
      await expect(updateStore(owner, s.id, { logoUrl: bad })).rejects.toMatchObject({ code: "image_invalid" });
    }
    await expect(updateStore(owner, s.id, { coverUrl: url })).rejects.toMatchObject({ code: "image_invalid" });
    await updateStore(owner, s.id, { logoUrl: url });
    expect((await getStoreSettings(s.id)).logoUrl).toBe(url);
  });

  it("deletes the previous photo from storage when it is replaced or removed", async () => {
    const { s, owner, img } = await setup();
    const first = await uploadStoreImage(owner, s.id, "cover", img);
    await updateStore(owner, s.id, { coverUrl: first.url });
    const second = await uploadStoreImage(owner, s.id, "cover", img);
    await updateStore(owner, s.id, { coverUrl: second.url });
    const key = (u: string) => new URL(u).pathname.slice(1);
    expect(memoryHas(key(first.url))).toBe(false);
    expect(memoryHas(key(second.url))).toBe(true);
    await updateStore(owner, s.id, { coverUrl: null });
    expect(memoryHas(key(second.url))).toBe(false);
  });
});
