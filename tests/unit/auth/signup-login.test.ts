import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { AuthError } from "@/server/auth/errors";
import { login } from "@/server/auth/login";
import { validateSessionToken } from "@/server/auth/session";
import { assertSignupRateLimit, registerOwner } from "@/server/auth/signup";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { truncateAll } from "../../setup/db";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

describe("registerOwner and login (brief)", () => {
  it("registers with a local Syrian phone and logs in with another format", async () => {
    await registerOwner({ name: "علي", identifier: "0944 123 456", password: "secret123", countryIso: "SY" });
    const { user } = await login({ identifier: "+963944123456", password: "secret123", countryIso: "SY" });
    expect(user.phone).toBe("+963944123456");
  });

  it("rejects a duplicate phone written differently", async () => {
    await registerOwner({ name: "علي", identifier: "0944123456", password: "secret123", countryIso: "SY" });
    await expect(registerOwner({ name: "x", identifier: "00963944123456", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "identifier_taken" });
  });

  it("gives the same error for unknown user and wrong password", async () => {
    await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    await expect(login({ identifier: "a@x.com", password: "nope1234", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(login({ identifier: "b@x.com", password: "secret123", countryIso: "SY" })).rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("refuses owners on the admin host", async () => {
    await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: "SY", requiredRole: "support" }))
      .rejects.toMatchObject({ code: "invalid_credentials" });
  });
});

describe("registerOwner", () => {
  it("stores exactly one identifier, a hashed password and owner defaults", async () => {
    const byEmail = await registerOwner({ name: " a ", identifier: "A@X.com", password: "secret123", countryIso: "SY" });
    expect(byEmail).toMatchObject({ name: "a", email: "a@x.com", phone: null, platformRole: "none", mustChangePassword: false });
    expect(byEmail.passwordHash.startsWith("$argon2id$")).toBe(true);
    const byPhone = await registerOwner({ name: "b", identifier: "0944123456", password: "secret123", countryIso: "SY" });
    expect(byPhone).toMatchObject({ email: null, phone: "+963944123456" });
  });

  it("rejects duplicate emails regardless of case", async () => {
    await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    await expect(registerOwner({ name: "b", identifier: "A@X.COM", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "identifier_taken" });
  });

  it("rejects invalid identifiers and short passwords", async () => {
    await expect(registerOwner({ name: "a", identifier: "123", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "invalid_identifier" });
    const err = await registerOwner({ name: "a", identifier: "a@x.com", password: "1234567", countryIso: "SY" }).catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect(err.code).toBe("weak_password");
    expect(await unscopedDb.user.count()).toBe(0);
    await expect(registerOwner({ name: "a", identifier: "a@x.com", password: "12345678", countryIso: "SY" })).resolves.toBeDefined();
  });

  it("assertSignupRateLimit gives requests without a known IP their own larger bucket", () => {
    for (let i = 0; i < 50; i++) expect(() => assertSignupRateLimit(null)).not.toThrow();
    expect(() => assertSignupRateLimit(null)).toThrow(expect.objectContaining({ code: "rate_limited" }));
    expect(() => assertSignupRateLimit("ip-3")).not.toThrow();
  });

  it("assertSignupRateLimit allows 5 signups per hour per IP hash", () => {
    for (let i = 0; i < 5; i++) expect(() => assertSignupRateLimit("ip-1")).not.toThrow();
    expect(() => assertSignupRateLimit("ip-1")).toThrow(expect.objectContaining({ code: "rate_limited" }));
    expect(() => assertSignupRateLimit("ip-2")).not.toThrow();
  });
});

describe("login", () => {
  it("returns a valid session token for the user", async () => {
    const created = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    const { user, token, expiresAt } = await login({ identifier: " A@x.COM ", password: "secret123", countryIso: "SY" });
    expect(user.id).toBe(created.id);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect((await validateSessionToken(token))?.user.id).toBe(created.id);
  });

  it("refuses invalid identifiers with invalid_credentials", async () => {
    await expect(login({ identifier: "nonsense", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("refuses deactivated users", async () => {
    const u = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    await unscopedDb.user.update({ where: { id: u.id }, data: { deactivatedAt: new Date() } });
    await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "invalid_credentials" });
    expect(await unscopedDb.session.count()).toBe(0);
  });

  it("requiredRole support accepts support and admin; admin accepts only admin", async () => {
    const support = await registerOwner({ name: "s", identifier: "s@x.com", password: "secret123", countryIso: "SY" });
    const admin = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: "SY" });
    await unscopedDb.user.update({ where: { id: support.id }, data: { platformRole: "support" } });
    await unscopedDb.user.update({ where: { id: admin.id }, data: { platformRole: "admin" } });

    await expect(login({ identifier: "s@x.com", password: "secret123", countryIso: "SY", requiredRole: "support" })).resolves.toBeDefined();
    await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: "SY", requiredRole: "support" })).resolves.toBeDefined();
    await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: "SY", requiredRole: "admin" })).resolves.toBeDefined();
    await expect(login({ identifier: "s@x.com", password: "secret123", countryIso: "SY", requiredRole: "admin" }))
      .rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("rate limits to 10 attempts per 15 minutes per normalized identifier", async () => {
    await registerOwner({ name: "a", identifier: "0944123456", password: "secret123", countryIso: "SY" });
    const formats = ["0944123456", "+963944123456", "00963944123456"];
    for (let i = 0; i < 10; i++) {
      await expect(login({ identifier: formats[i % 3], password: "wrong-pass", countryIso: "SY" }))
        .rejects.toMatchObject({ code: "invalid_credentials" });
    }
    // The 11th attempt is refused even with the right password, in any format.
    await expect(login({ identifier: "0944 123 456", password: "secret123", countryIso: "SY" }))
      .rejects.toMatchObject({ code: "rate_limited" });
    // Other identifiers are unaffected.
    await registerOwner({ name: "b", identifier: "b@x.com", password: "secret123", countryIso: "SY" });
    await expect(login({ identifier: "b@x.com", password: "secret123", countryIso: "SY" })).resolves.toBeDefined();
  });
});
