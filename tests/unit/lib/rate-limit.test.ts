import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, resetRateLimits } from "@/server/lib/rate-limit";

beforeEach(() => {
  resetRateLimits();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("checkRateLimit", () => {
  it("allows up to the limit, then refuses", () => {
    for (let i = 0; i < 3; i++) expect(checkRateLimit("k", 3, 60)).toBe(true);
    expect(checkRateLimit("k", 3, 60)).toBe(false);
    expect(checkRateLimit("k", 3, 60)).toBe(false);
  });

  it("counts keys separately", () => {
    expect(checkRateLimit("a", 1, 60)).toBe(true);
    expect(checkRateLimit("a", 1, 60)).toBe(false);
    expect(checkRateLimit("b", 1, 60)).toBe(true);
  });

  it("allows again once the window has passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
    expect(checkRateLimit("k", 1, 60)).toBe(true);
    expect(checkRateLimit("k", 1, 60)).toBe(false);
    vi.setSystemTime(new Date("2026-12-04T10:00:59Z"));
    expect(checkRateLimit("k", 1, 60)).toBe(false);
    vi.setSystemTime(new Date("2026-12-04T10:01:00Z"));
    expect(checkRateLimit("k", 1, 60)).toBe(true);
  });

  it("resetRateLimits clears every key", () => {
    expect(checkRateLimit("k", 1, 60)).toBe(true);
    resetRateLimits();
    expect(checkRateLimit("k", 1, 60)).toBe(true);
  });
});
