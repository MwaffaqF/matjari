import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { changePassword } from "@/server/auth/change-password";
import { login } from "@/server/auth/login";
import { validateSessionToken } from "@/server/auth/session";
import { registerOwner } from "@/server/auth/signup";
import { resetRateLimits } from "@/server/lib/rate-limit";
import { truncateAll } from "../../setup/db";

const SY = "SY";

beforeEach(async () => {
  await truncateAll();
  resetRateLimits();
});

describe("changePassword", () => {
  it("changePassword clears mustChangePassword and logs out other sessions", async () => {
    const u = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: SY });
    await unscopedDb.user.update({ where: { id: u.id }, data: { mustChangePassword: true } });
    const current = await login({ identifier: "a@x.com", password: "secret123", countryIso: SY });
    const other = await login({ identifier: "a@x.com", password: "secret123", countryIso: SY });
    const currentSession = (await validateSessionToken(current.token))!.session;

    await changePassword(u.id, "secret123", "new-secret-1", currentSession.id);

    const after = await unscopedDb.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.mustChangePassword).toBe(false);
    expect(await validateSessionToken(other.token)).toBeNull();
    expect(await validateSessionToken(current.token)).not.toBeNull();
    await expect(login({ identifier: "a@x.com", password: "secret123", countryIso: SY })).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(login({ identifier: "a@x.com", password: "new-secret-1", countryIso: SY })).resolves.toBeDefined();
  });

  it("logs out every session when no current session is given", async () => {
    const u = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: SY });
    const s = await login({ identifier: "a@x.com", password: "secret123", countryIso: SY });
    await changePassword(u.id, "secret123", "new-secret-1");
    expect(await validateSessionToken(s.token)).toBeNull();
  });

  it("rejects a wrong current password and a weak new password without changing anything", async () => {
    const u = await registerOwner({ name: "a", identifier: "a@x.com", password: "secret123", countryIso: SY });
    await unscopedDb.user.update({ where: { id: u.id }, data: { mustChangePassword: true } });
    const s = await login({ identifier: "a@x.com", password: "secret123", countryIso: SY });

    await expect(changePassword(u.id, "wrong-pass", "new-secret-1")).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(changePassword(u.id, "secret123", "short")).rejects.toMatchObject({ code: "weak_password" });
    await expect(changePassword("missing-user", "secret123", "new-secret-1")).rejects.toMatchObject({ code: "invalid_credentials" });

    const after = await unscopedDb.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.mustChangePassword).toBe(true);
    expect(after.passwordHash).toBe(u.passwordHash);
    expect(await validateSessionToken(s.token)).not.toBeNull();
  });

  it("refuses to keep the same password, so a forced change cannot be skipped", async () => {
    const u = await registerOwner({ name: "a", identifier: "a@x.com", password: "temp-pass-1", countryIso: SY });
    await unscopedDb.user.update({ where: { id: u.id }, data: { mustChangePassword: true } });
    const s = await login({ identifier: "a@x.com", password: "temp-pass-1", countryIso: SY });

    await expect(changePassword(u.id, "temp-pass-1", "temp-pass-1")).rejects.toMatchObject({ code: "same_password" });

    const after = await unscopedDb.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.mustChangePassword).toBe(true);
    expect(after.passwordHash).toBe(u.passwordHash);
    expect(await validateSessionToken(s.token)).not.toBeNull();
  });
});
