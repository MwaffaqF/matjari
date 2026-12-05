import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unscopedDb } from "@/server/db/client";
import {
  SESSION_COOKIE,
  createSession,
  invalidateSession,
  invalidateUserSessions,
  sessionCookieOptions,
  validateSessionToken,
} from "@/server/auth/session";
import { truncateAll } from "../../setup/db";

const DAY = 24 * 60 * 60 * 1000;

async function makeUser(tag: string) {
  return unscopedDb.user.create({ data: { name: tag, email: `${tag}@x.com`, passwordHash: "x" } });
}

beforeEach(async () => {
  await truncateAll();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sessions", () => {
  it("creates a base32 token and stores only its sha256", async () => {
    const user = await makeUser("a");
    const before = Date.now();
    const { token, expiresAt } = await createSession(user.id);
    expect(token).toMatch(/^[a-z2-7]{52}$/);
    const rows = await unscopedDb.session.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(createHash("sha256").update(token).digest("hex"));
    expect(rows[0].id).not.toContain(token);
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY - 1000);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY);
    const other = await createSession(user.id);
    expect(other.token).not.toBe(token);
  });

  it("validates a fresh token and returns session and user", async () => {
    const user = await makeUser("a");
    const { token } = await createSession(user.id);
    const result = await validateSessionToken(token);
    expect(result?.user.id).toBe(user.id);
    expect(result?.session.userId).toBe(user.id);
  });

  it("returns null for unknown or malformed tokens", async () => {
    expect(await validateSessionToken("a".repeat(52))).toBeNull();
    expect(await validateSessionToken("")).toBeNull();
    expect(await validateSessionToken("not a token")).toBeNull();
  });

  it("expired or deactivated sessions are invalid", async () => {
    const user = await makeUser("a");
    const expired = await createSession(user.id);
    await unscopedDb.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await validateSessionToken(expired.token)).toBeNull();

    const live = await createSession(user.id);
    expect(await validateSessionToken(live.token)).not.toBeNull();
    await unscopedDb.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() } });
    expect(await validateSessionToken(live.token)).toBeNull();
  });

  it("extends the session to 30 days when fewer than 15 days remain", async () => {
    const user = await makeUser("a");
    const { token } = await createSession(user.id);
    const id = createHash("sha256").update(token).digest("hex");

    const sixteen = new Date(Date.now() + 16 * DAY);
    await unscopedDb.session.update({ where: { id }, data: { expiresAt: sixteen } });
    const notExtended = await validateSessionToken(token);
    expect(notExtended?.session.expiresAt.getTime()).toBe(sixteen.getTime());
    expect((await unscopedDb.session.findUniqueOrThrow({ where: { id } })).expiresAt.getTime()).toBe(sixteen.getTime());

    await unscopedDb.session.update({ where: { id }, data: { expiresAt: new Date(Date.now() + 14 * DAY) } });
    const extended = await validateSessionToken(token);
    const stored = await unscopedDb.session.findUniqueOrThrow({ where: { id } });
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
    expect(extended?.session.expiresAt.getTime()).toBe(stored.expiresAt.getTime());
  });

  it("extends with updateMany and returns null when the session is deleted concurrently", async () => {
    const user = await makeUser("a");
    const { token } = await createSession(user.id);
    const id = createHash("sha256").update(token).digest("hex");
    await unscopedDb.session.update({ where: { id }, data: { expiresAt: new Date(Date.now() + 14 * DAY) } });

    // The session row disappears between the lookup and the extension write (e.g. a logout).
    const findUnique = unscopedDb.session.findUnique.bind(unscopedDb.session);
    vi.spyOn(unscopedDb.session, "findUnique").mockImplementationOnce((async (args: Parameters<typeof findUnique>[0]) => {
      const found = await findUnique(args);
      await unscopedDb.session.deleteMany({ where: { id } });
      return found;
    }) as unknown as typeof unscopedDb.session.findUnique);
    const update = vi.spyOn(unscopedDb.session, "update");
    const updateMany = vi.spyOn(unscopedDb.session, "updateMany");

    await expect(validateSessionToken(token)).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it("invalidateSession and invalidateUserSessions delete sessions", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");
    const a1 = await createSession(a.id);
    const a2 = await createSession(a.id);
    const b1 = await createSession(b.id);

    const s1 = await validateSessionToken(a1.token);
    await invalidateSession(s1!.session.id);
    expect(await validateSessionToken(a1.token)).toBeNull();
    expect(await validateSessionToken(a2.token)).not.toBeNull();
    await expect(invalidateSession(s1!.session.id)).resolves.toBeUndefined();

    await invalidateUserSessions(a.id);
    expect(await validateSessionToken(a2.token)).toBeNull();
    expect(await validateSessionToken(b1.token)).not.toBeNull();
  });

  it("cookie is host-only, httpOnly, lax and expires with the session", () => {
    expect(SESSION_COOKIE).toBe("matjari_session");
    const expiresAt = new Date(Date.now() + DAY);
    const opts = sessionCookieOptions(expiresAt);
    expect(opts).toEqual({ httpOnly: true, sameSite: "lax", secure: false, path: "/", expires: expiresAt });
    expect(opts).not.toHaveProperty("domain");
  });
});
