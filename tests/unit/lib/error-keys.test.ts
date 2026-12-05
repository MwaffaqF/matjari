import { describe, expect, it } from "vitest";
import { z } from "zod";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { AuthError } from "@/server/auth/errors";
import { hashClientIp } from "@/server/lib/client-ip";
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

describe("hashClientIp", () => {
  it("hashes the first forwarded address with the salt", () => {
    const a = hashClientIp("1.2.3.4, 10.0.0.1", "salt-salt-salt-salt");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(hashClientIp(" 1.2.3.4 ", "salt-salt-salt-salt"));
    expect(a).not.toBe(hashClientIp("1.2.3.5", "salt-salt-salt-salt"));
    expect(a).not.toBe(hashClientIp("1.2.3.4", "other-salt-other-salt"));
    expect(hashClientIp(null, "s")).toBe(hashClientIp("", "s"));
  });
});
