import { describe, expect, it } from "vitest";
import { z } from "zod";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { AuthError } from "@/server/auth/errors";
import { clientIpFromForwardedFor, hashClientIp } from "@/server/lib/client-ip";
import { AUTH_ERROR_KEYS, STORE_REQUEST_ERROR_KEYS, errorKeyFor } from "@/server/lib/error-keys";
import { StoreRequestError } from "@/server/stores/requests";

const allKeys = [...Object.values(AUTH_ERROR_KEYS), ...Object.values(STORE_REQUEST_ERROR_KEYS), "invalid_input", "unknown", "reason_required"];

describe("error message keys", () => {
  it.each(allKeys)("%s has a non-empty message in both languages", (key) => {
    expect((ar.errors as Record<string, string>)[key]).toBeTruthy();
    expect((en.errors as Record<string, string>)[key]).toBeTruthy();
  });

  it("both languages define the same error keys", () => {
    expect(Object.keys(ar.errors).sort()).toEqual(Object.keys(en.errors).sort());
  });

  it("maps expected errors to their key and anything else to unknown", () => {
    expect(errorKeyFor(new AuthError("same_password"))).toBe("same_password");
    expect(errorKeyFor(new StoreRequestError("slug_taken"))).toBe("slug_taken");
    expect(errorKeyFor(z.string().safeParse(1).error)).toBe("invalid_input");
    const spy = console.error;
    console.error = () => {};
    try {
      expect(errorKeyFor(new Error("boom"))).toBe("unknown");
    } finally {
      console.error = spy;
    }
  });
});

describe("message files", () => {
  const flatten = (obj: object, prefix = ""): string[] =>
    Object.entries(obj).flatMap(([k, v]) =>
      typeof v === "object" && v !== null ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it("Arabic and English have exactly the same keys", () => {
    expect(flatten(ar).sort()).toEqual(flatten(en).sort());
  });
});

describe("clientIpFromForwardedFor", () => {
  it("with 0 hops uses the right-most entry", () => {
    expect(clientIpFromForwardedFor("6.6.6.6, 1.2.3.4", 0)).toBe("1.2.3.4");
    expect(clientIpFromForwardedFor("1.2.3.4", 0)).toBe("1.2.3.4");
  });

  it("with N hops uses the entry N from the right, ignoring forged entries on the left", () => {
    expect(clientIpFromForwardedFor("6.6.6.6, 1.2.3.4", 1)).toBe("1.2.3.4");
    expect(clientIpFromForwardedFor("forged, 1.2.3.4, 10.0.0.1", 2)).toBe("1.2.3.4");
    expect(clientIpFromForwardedFor("1.2.3.4, 10.0.0.1", 2)).toBe("1.2.3.4");
  });

  it("treats a list shorter than the hop count as missing", () => {
    expect(clientIpFromForwardedFor("10.0.0.1", 2)).toBeNull();
  });

  it("treats a missing or blank header as missing and trims whitespace", () => {
    expect(clientIpFromForwardedFor(null, 0)).toBeNull();
    expect(clientIpFromForwardedFor(undefined, 1)).toBeNull();
    expect(clientIpFromForwardedFor("  ,  ", 0)).toBeNull();
    expect(clientIpFromForwardedFor("  1.2.3.4 ,  10.0.0.1  ", 1)).toBe("10.0.0.1");
    expect(clientIpFromForwardedFor(" 1.2.3.4 ,, 10.0.0.1 ", 2)).toBe("1.2.3.4");
  });
});

describe("hashClientIp", () => {
  it("is a salted sha256 of the IP", () => {
    const a = hashClientIp("1.2.3.4", "salt-salt-salt-salt");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(hashClientIp("1.2.3.4", "salt-salt-salt-salt"));
    expect(a).not.toBe(hashClientIp("1.2.3.5", "salt-salt-salt-salt"));
    expect(a).not.toBe(hashClientIp("1.2.3.4", "other-salt-other-salt"));
  });
});
