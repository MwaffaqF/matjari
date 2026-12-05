import "server-only";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  ROOT_DOMAIN: z.string().min(1),
  AUDIT_SALT: z.string().min(16),
  // Reverse proxies in front of the app that append to x-forwarded-for (0 = none, e.g. local dev).
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof envSchema>;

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
