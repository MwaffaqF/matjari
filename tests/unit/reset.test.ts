import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { resetPasswordBySupport } from "@/server/auth/reset";
import { createSession } from "@/server/auth/session";
import { truncateAll } from "../setup/db";

let supportId: string;
let ownerId: string;
let otherOwnerId: string;

beforeEach(async () => {
  await truncateAll();
  const mk = (name: string, platformRole: "none" | "support" | "admin", extra = {}) =>
    unscopedDb.user.create({ data: { name, email: `${name}@x.test`, passwordHash: "old", platformRole, ...extra } });
  supportId = (await mk("support", "support")).id;
  ownerId = (await mk("owner", "none")).id;
  otherOwnerId = (await mk("other", "none")).id;
});

describe("resetPasswordBySupport", () => {
  it("sets a temporary password, forces change and audits", async () => {
    await createSession(ownerId);
    const temp = await resetPasswordBySupport(supportId, ownerId);
    expect(temp).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
    const u = await unscopedDb.user.findUniqueOrThrow({ where: { id: ownerId } });
    expect(u.mustChangePassword).toBe(true);
    expect(u.passwordHash).not.toBe("old");
    expect(await unscopedDb.session.count({ where: { userId: ownerId } })).toBe(0);
    expect(await unscopedDb.auditLog.count({ where: { action: "user.password_reset", targetId: ownerId, actorId: supportId } })).toBe(1);
  });

  it("an owner cannot reset passwords", async () => {
    await expect(resetPasswordBySupport(ownerId, otherOwnerId)).rejects.toThrow();
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: otherOwnerId } })).passwordHash).toBe("old");
  });

  it("a deactivated support actor is rejected", async () => {
    await unscopedDb.user.update({ where: { id: supportId }, data: { deactivatedAt: new Date() } });
    await expect(resetPasswordBySupport(supportId, ownerId)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("support cannot reset admin or support accounts; admins cannot reset admins or themselves", async () => {
    const admin = await unscopedDb.user.create({ data: { name: "admin", email: "admin@x.test", passwordHash: "old", platformRole: "admin" } });
    const support2 = await unscopedDb.user.create({ data: { name: "support2", email: "support2@x.test", passwordHash: "old", platformRole: "support" } });
    const admin2 = await unscopedDb.user.create({ data: { name: "admin2", email: "admin2@x.test", passwordHash: "old", platformRole: "admin" } });
    await expect(resetPasswordBySupport(supportId, admin.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(resetPasswordBySupport(supportId, support2.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(resetPasswordBySupport(supportId, supportId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(resetPasswordBySupport(admin.id, admin2.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(resetPasswordBySupport(admin.id, admin.id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await resetPasswordBySupport(admin.id, support2.id)).toHaveLength(10);
    expect((await unscopedDb.user.findUniqueOrThrow({ where: { id: admin2.id } })).passwordHash).toBe("old");
  });

  it("an unknown target throws", async () => {
    await expect(resetPasswordBySupport(supportId, "nope")).rejects.toThrow();
  });
});
