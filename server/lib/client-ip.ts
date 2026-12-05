import { createHash } from "node:crypto";

/**
 * Salted sha256 of the client IP taken from `x-forwarded-for` (first entry), for rate-limit
 * keys. A missing header hashes as "unknown", so those requests share one bucket.
 */
export function hashClientIp(forwardedFor: string | null | undefined, salt: string): string {
  const ip = forwardedFor?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`${ip}${salt}`).digest("hex");
}
