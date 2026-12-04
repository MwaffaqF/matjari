/**
 * Fixed-window rate limiter, held in memory (one process). The interface stays the same when
 * it moves to a shared store such as Redis.
 */
type Window = { count: number; resetAt: number };

const windows = new Map<string, Window>();
let lastSweep = 0;

function sweep(now: number): void {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
}

/**
 * Records one attempt for `key` and returns true if it is within `limit` attempts per
 * `windowSec` seconds, false if it should be refused.
 */
export function checkRateLimit(key: string, limit: number, windowSec: number): boolean {
  const now = Date.now();
  sweep(now);
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return limit >= 1;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

/** Clears every counter. For tests. */
export function resetRateLimits(): void {
  windows.clear();
  lastSweep = 0;
}
