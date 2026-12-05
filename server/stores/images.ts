import "server-only";
import { randomUUID } from "node:crypto";
import { recordAudit } from "@/server/audit/audit";
import { processImage, type ImageKind } from "@/server/images/process";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { unscopedDb } from "@/server/db/client";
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

/**
 * True only for an image URL that uploadStoreImage stored for this store and kind: the exact URL is
 * looked up in the store's audit trail, so foreign hosts, other stores' folders and hand-made URLs
 * never pass, whatever they look like.
 */
export async function isUploadedStoreImage(storeId: string, kind: ImageKind, url: string): Promise<boolean> {
  if (url.length === 0 || url.length > 500) return false;
  const row = await unscopedDb.auditLog.findFirst({
    where: { storeId, action: "store.image_uploaded", AND: [{ after: { path: ["url"], equals: url } }, { after: { path: ["kind"], equals: kind } }] },
    select: { id: true },
  });
  return row !== null;
}
