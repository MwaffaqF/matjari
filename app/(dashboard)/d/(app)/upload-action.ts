"use server";

import { requireStoreAccess } from "@/server/auth/guards";
import { errorKeyFor, type ErrorKey } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { IMAGE_KINDS, type ImageKind } from "@/server/images/process";
import { uploadStoreImage } from "@/server/stores/images";

export type UploadResult = { ok: true; url: string } | { ok: false; error: ErrorKey };

const OWNER_KINDS = new Set<ImageKind>(["logo", "cover"]);

/** Uploads one image for the signed-in member's store. Logo and cover are owner-only. */
export async function uploadImageAction(formData: FormData): Promise<UploadResult> {
  const kind = formData.get("kind");
  const file = formData.get("file");
  if (typeof kind !== "string" || !(IMAGE_KINDS as readonly string[]).includes(kind) || !(file instanceof File)) {
    return { ok: false, error: "invalid_input" };
  }
  const roles = OWNER_KINDS.has(kind as ImageKind) ? (["owner"] as const) : undefined;
  const { user, store } = await requireStoreAccess(roles ? { roles: [...roles] } : {});
  try {
    const { url } = await uploadStoreImage(user.id, store.id, kind as ImageKind, Buffer.from(await file.arrayBuffer()), await requestClientIp());
    return { ok: true, url };
  } catch (error) {
    return { ok: false, error: errorKeyFor(error) };
  }
}
