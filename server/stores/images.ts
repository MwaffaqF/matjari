import "server-only";
import { randomUUID } from "node:crypto";
import { recordAudit } from "@/server/audit/audit";
import { processImage, type ImageKind } from "@/server/images/process";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { putObject } from "@/server/storage/storage";

export class UploadError extends Error {
  constructor(public readonly code: "rate_limited") {
    super(code);
    this.name = "UploadError";
  }
}

/** Processes and stores one image for the caller's own store. `storeId` comes from requireStoreAccess(). */
export async function uploadStoreImage(
  actorId: string,
  storeId: string,
  kind: ImageKind,
  input: Buffer,
  ip?: string | null,
): Promise<{ url: string }> {
  if (!checkRateLimit(`upload:${storeId}`, 30, 10 * 60)) throw new UploadError("rate_limited");
  const image = await processImage(input, kind);
  const key = `stores/${storeId}/${kind}/${randomUUID().replace(/-/g, "")}.webp`;
  const { url } = await putObject(key, image.data, "image/webp");
  await recordAudit({
    actorId,
    storeId,
    action: "store.image_uploaded",
    targetType: "image",
    after: { kind, url, width: image.width, height: image.height, bytes: image.data.byteLength },
    ip: ip ?? undefined,
  });
  return { url };
}
