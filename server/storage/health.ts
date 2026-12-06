import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { env } from "@/server/env";
import { deleteObject, putObject, StorageError } from "./storage";

export type StorageCheck = { ok: true; driver: string } | { ok: false; driver: string; code: "storage_not_configured" | "storage_failed" };

/** Uploads and deletes a tiny image to prove the configured storage works end to end. */
export async function checkStorage(): Promise<StorageCheck> {
  const driver = env.STORAGE_DRIVER;
  try {
    const body = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#8E1F35" } }).webp().toBuffer();
    const { url } = await putObject(`health/${randomUUID().replace(/-/g, "")}.webp`, body, "image/webp");
    await deleteObject(url);
    return { ok: true, driver };
  } catch (error) {
    if (error instanceof StorageError) {
      if (error.code === "storage_failed") console.error("storage check failed", error.cause);
      return { ok: false, driver, code: error.code };
    }
    console.error("storage check failed", error);
    return { ok: false, driver, code: "storage_failed" };
  }
}
