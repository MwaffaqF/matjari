import { describe, expect, it } from "vitest";
import { authSectionOf, sessionCookieName, sessionCookieRefresh } from "@/server/auth/session-cookie-policy";

const DAY = 24 * 60 * 60 * 1000;
const TOKEN = "a".repeat(52);
const NOW = Date.UTC(2026, 11, 5);

describe("session cookie names", () => {
  it("are separate per section, so admin and dashboard sessions coexist on one host", () => {
    expect(sessionCookieName("admin")).toBe("matjari_session_admin");
    expect(sessionCookieName("dashboard")).toBe("matjari_session_dash");
  });

  it("only admin and dashboard carry a session", () => {
    expect(authSectionOf("admin")).toBe("admin");
    expect(authSectionOf("dashboard")).toBe("dashboard");
    expect(authSectionOf("marketing")).toBeNull();
    expect(authSectionOf("storefront")).toBeNull();
  });
});

describe("sessionCookieRefresh", () => {
  it("re-sets the section's session cookie on GET with the same value and a fresh 30-day expiry", () => {
    expect(sessionCookieRefresh({ method: "GET", section: "dashboard", token: TOKEN, now: NOW, secure: false })).toEqual({
      name: "matjari_session_dash",
      value: TOKEN,
      options: { httpOnly: true, sameSite: "lax", secure: false, path: "/", expires: new Date(NOW + 30 * DAY) },
    });
  });

  it("uses the admin cookie on the admin section", () => {
    expect(sessionCookieRefresh({ method: "GET", section: "admin", token: TOKEN, now: NOW, secure: false })?.name).toBe(
      "matjari_session_admin",
    );
  });

  it("is host-only and secure in production", () => {
    const refresh = sessionCookieRefresh({ method: "GET", section: "dashboard", token: TOKEN, now: NOW, secure: true });
    expect(refresh?.options.secure).toBe(true);
    expect(refresh?.options).not.toHaveProperty("domain");
  });

  it("does nothing for non-GET requests", () => {
    for (const method of ["POST", "HEAD", "PUT", "DELETE"]) {
      expect(sessionCookieRefresh({ method, section: "dashboard", token: TOKEN, now: NOW, secure: false })).toBeNull();
    }
  });

  it("does nothing without a well-formed session cookie", () => {
    expect(sessionCookieRefresh({ method: "GET", section: "dashboard", token: undefined, now: NOW, secure: false })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", section: "dashboard", token: "", now: NOW, secure: false })).toBeNull();
    expect(sessionCookieRefresh({ method: "GET", section: "dashboard", token: "not a token", now: NOW, secure: false })).toBeNull();
  });
});
