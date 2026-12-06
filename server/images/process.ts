import "server-only";
import sharp, { type Metadata } from "sharp";

export const IMAGE_KINDS = ["logo", "cover", "product", "category", "banner"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Refuse decompression bombs: 40 megapixels is far above any phone photo. */
const LIMIT_INPUT_PIXELS = 40_000_000;

export class ImageError extends Error {
  constructor(public readonly code: "too_large" | "not_image" | "too_small") {
    super(code);
    this.name = "ImageError";
  }
}

const ACCEPTED = new Set(["jpeg", "png", "webp", "gif", "avif", "heif"]);

/**
 * Validates an uploaded image and re-encodes it to WebP: auto-rotated, metadata stripped.
 * logo → 512×512 cover crop; cover/banner → fit inside 1600×900; product/category → inside 1200×1200.
 */
export async function processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number }> {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError("too_large");
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: false }).metadata(); // header only; size checked below
  } catch {
    throw new ImageError("not_image");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new ImageError("not_image");
  if ((meta.width ?? 0) < 64 || (meta.height ?? 0) < 64) throw new ImageError("too_small");
  if ((meta.width ?? 0) * (meta.height ?? 0) > LIMIT_INPUT_PIXELS) throw new ImageError("too_large");

  const pipeline = sharp(input, { failOn: "error", limitInputPixels: LIMIT_INPUT_PIXELS }).rotate();
  if (kind === "logo") pipeline.resize(512, 512, { fit: "cover" });
  else if (kind === "cover" || kind === "banner") pipeline.resize(1600, 900, { fit: "inside", withoutEnlargement: true });
  else pipeline.resize(1200, 1200, { fit: "inside", withoutEnlargement: true });

  try {
    const { data, info } = await pipeline.webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageError("not_image");
  }
}
