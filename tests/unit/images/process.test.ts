import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, processImage } from "@/server/images/process";

const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#8E1F35" } }).jpeg().toBuffer();

describe("processImage", () => {
  it("crops logos to a 512px webp square", async () => {
    const out = await processImage(await jpeg(3000, 2000), "logo");
    expect([out.width, out.height]).toEqual([512, 512]);
    expect((await sharp(out.data).metadata()).format).toBe("webp");
  });

  it("fits covers inside 1600x900 without enlarging", async () => {
    const big = await processImage(await jpeg(4000, 3000), "cover");
    expect(big.width).toBeLessThanOrEqual(1600);
    expect(big.height).toBeLessThanOrEqual(900);
    const small = await processImage(await jpeg(800, 400), "cover");
    expect([small.width, small.height]).toEqual([800, 400]);
  });

  it("rejects non-images, oversize input and tiny images", async () => {
    await expect(processImage(Buffer.from("not an image"), "logo")).rejects.toMatchObject({ code: "not_image" });
    await expect(processImage(Buffer.alloc(MAX_UPLOAD_BYTES + 1), "cover")).rejects.toMatchObject({ code: "too_large" });
    await expect(processImage(await jpeg(20, 20), "logo")).rejects.toMatchObject({ code: "too_small" });
  });

  it("refuses images over 40 megapixels (decompression bombs)", async () => {
    const huge = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: "#000" } }).png({ compressionLevel: 9 }).toBuffer();
    await expect(processImage(huge, "product")).rejects.toMatchObject({ code: "too_large" });
  });

  it("strips EXIF metadata", async () => {
    const withExif = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#000" } })
      .withExif({ IFD0: { Copyright: "secret-location" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const out = await processImage(withExif, "product");
    expect((await sharp(out.data).metadata()).exif).toBeUndefined();
  });
});
