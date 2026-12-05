import { describe, expect, it } from "vitest";
import { sessionCookieRefresh } from "@/server/auth/session-cookie-policy";

const DAY = 24 * 60 * 60 * 1000;
const TOKEN = "a".repeat(52);
const NOW = Date.UTC(2026, 11, 5);

describe("sessionCookieRefresh", () => {
  it("re-sets the session cookie on GET with the same value and a fresh 30-day expiry", () => {
    expect(sessionCookieRefresh({ method: "GET", token: TOKEN, now: NOW, secure: false })).toEqual({
      name: "matjari_session",
      value: TOKEN,
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", expires: new Date(NOW + 30 * DAY) },
    });
  });

  it("is host-only and secure in production", () => {
    const refresh = sessionCookieRefresh({ method: "GET", token: TOKEN, now: NOW, secure: true });
    expect(refresh?.options.secure).toBe(true);
    expect(refresh?.options).not.toHaveProperty("domain");
  });

  it("does nothing for non-GET requests", () => {
    for (const method of ["POST", "HEAD", "PUT", "DELETE"]) {
      expect(sessionCookieRefresh({ method, token: TOKEN, now: NOW, secure: false })).toBeNull();
    }
  });

  it("does nothing without a well-formed session cookie", () => {
    expect(sessionCookieRefresh({ method: "GET", token: undefined, now: NOW, secure: false })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", token: "", now: NOW, secure: false })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", token: "not a token", now: NOW, secure: false })).toBeNull();
  });
});
