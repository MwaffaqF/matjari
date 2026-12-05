import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { env } from "@/server/env";

/**
 * Image storage behind one interface. Keys are always `stores/{storeId}/{kind}/{id}.webp` (or
 * `health/...` for the admin check). Drivers:
 *   - vercel-blob: public Vercel Blob store (production); needs BLOB_READ_WRITE_TOKEN.
 *   - local: files under .uploads/, served by the dev-only /api/dev-uploads route.
 *   - memory: in-process map (tests).
 */
export class StorageError extends Error {
  constructor(public readonly code: "storage_not_configured" | "storage_failed", cause?: unknown) {
    super(code, { cause });
    this.name = "StorageError";
  }
}

const memory = new Map<string, { body: Buffer; contentType: string }>();
export const LOCAL_UPLOAD_ROUTE = "/api/dev-uploads/";
const LOCAL_DIR = path.join(process.cwd(), ".uploads");
const MEMORY_ORIGIN = "https://memory.storage.test/";

const KEY = /^(stores\/[A-Za-z0-9_-]+\/(logo|cover|product|category|banner)|health)\/[A-Za-z0-9_-]+\.webp$/;

function assertKey(key: string): void {
  if (!KEY.test(key)) throw new Error(`invalid storage key: ${key}`);
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<{ url: string }> {
  assertKey(key);
  switch (env.STORAGE_DRIVER) {
    case "memory":
      memory.set(key, { body, contentType });
      return { url: `${MEMORY_ORIGIN}${key}` };
    case "local": {
      const file = path.join(LOCAL_DIR, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
      return { url: `${LOCAL_UPLOAD_ROUTE}${key}` };
    }
    case "vercel-blob": {
      if (!env.BLOB_READ_WRITE_TOKEN) throw new StorageError("storage_not_configured");
      try {
        const blob = await put(key, body, {
          access: "public",
          contentType,
          addRandomSuffix: false,
          allowOverwrite: false,
          cacheControlMaxAge: 60 * 60 * 24 * 365,
          token: env.BLOB_READ_WRITE_TOKEN,
        });
        return { url: blob.url };
      } catch (error) {
        throw new StorageError("storage_failed", error);
      }
    }
  }
}

export async function deleteObject(url: string): Promise<void> {
  switch (env.STORAGE_DRIVER) {
    case "memory":
      memory.delete(url.replace(MEMORY_ORIGIN, ""));
      return;
    case "local": {
      const key = url.startsWith(LOCAL_UPLOAD_ROUTE) ? url.slice(LOCAL_UPLOAD_ROUTE.length) : null;
      if (key && KEY.test(key)) await rm(path.join(LOCAL_DIR, key), { force: true });
      return;
    }
    case "vercel-blob": {
      if (!env.BLOB_READ_WRITE_TOKEN) throw new StorageError("storage_not_configured");
      try {
        await del(url, { token: env.BLOB_READ_WRITE_TOKEN });
      } catch (error) {
        throw new StorageError("storage_failed", error);
      }
    }
  }
}

/** Reads a locally stored file (dev route only). */
export async function readLocalObject(key: string): Promise<Buffer | null> {
  if (env.STORAGE_DRIVER !== "local" || !KEY.test(key)) return null;
  try {
    return await readFile(path.join(LOCAL_DIR, key));
  } catch {
    return null;
  }
}

/**
 * True when `url` is an image this platform stored for `storeId`: our storage host (Vercel Blob
 * public host, the dev route or the test origin) and a path under `stores/{storeId}/`.
 */
export function isStoreImageUrl(url: string, storeId: string): boolean {
  const prefix = `stores/${storeId}/`;
  if (url.startsWith(LOCAL_UPLOAD_ROUTE)) return env.STORAGE_DRIVER === "local" && KEY.test(url.slice(LOCAL_UPLOAD_ROUTE.length)) && url.slice(LOCAL_UPLOAD_ROUTE.length).startsWith(prefix);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const key = parsed.pathname.replace(/^\//, "");
  if (parsed.search || parsed.hash || !KEY.test(key) || !key.startsWith(prefix)) return false;
  if (env.STORAGE_DRIVER === "memory") return parsed.origin + "/" === MEMORY_ORIGIN;
  return parsed.protocol === "https:" && parsed.hostname.endsWith(".public.blob.vercel-storage.com");
}
