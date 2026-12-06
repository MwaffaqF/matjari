import "server-only";
import { z } from "zod";

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    ROOT_DOMAIN: z.string().min(1),
    AUDIT_SALT: z.string().min(16),
    // Reverse proxies in front of the app that append to x-forwarded-for (0 = none, e.g. local dev).
    // Required in production: a wrong default would make the client IP spoofable.
    TRUSTED_PROXY_HOPS: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.coerce.number().int().min(0).optional(),
    ),
    // Single-host mode: sections live under /_admin, /_dashboard and /_s/{slug} on ROOT_DOMAIN.
    PREVIEW_PATH_ROUTING: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    ),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    // Image storage: "vercel-blob" (production), "local" (files under .uploads, development only),
    // "memory" (tests). Unset: vercel-blob in production, local in development, memory in tests.
    STORAGE_DRIVER: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["vercel-blob", "local", "memory"]).optional()),
    // Added automatically by Vercel when a Blob store is connected to the project.
    BLOB_READ_WRITE_TOKEN: z.preprocess((value) => (value === "" ? undefined : value), z.string().optional()),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production" && (value.STORAGE_DRIVER === "local" || value.STORAGE_DRIVER === "memory")) {
      ctx.addIssue({ code: "custom", path: ["STORAGE_DRIVER"], message: "local and memory storage are not allowed in production" });
    }
    if (value.NODE_ENV === "production" && value.TRUSTED_PROXY_HOPS === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUSTED_PROXY_HOPS"],
        message: "required in production (number of trusted reverse proxies, 0 if none)",
      });
    }
  })
  .transform((value) => ({
    ...value,
    TRUSTED_PROXY_HOPS: value.TRUSTED_PROXY_HOPS ?? 0,
    STORAGE_DRIVER:
      value.STORAGE_DRIVER ?? (value.NODE_ENV === "production" ? "vercel-blob" : value.NODE_ENV === "test" ? "memory" : "local"),
  }));

export type Env = z.output<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${details}`);
  }
  return result.data;
}

export const env = parseEnv(process.env);
