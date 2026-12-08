import { beforeEach, describe, expect, it } from "vitest";
import { AUDIT_PAGE_SIZE, listAuditActions, listAuditLog, openStoreView } from "@/server/admin/audit";
import { recordAudit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { toLocalInput } from "@/server/lib/datetime";
import { truncateAll } from "@/tests/setup/db";
import { makeStores } from "@/tests/setup/factories";

beforeEach(truncateAll);

describe("audit log", () => {
  it("filters by store, user, action prefix and date, and pages", async () => {
    const [s, other] = await makeStores(2);
    const admin = await unscopedDb.user.create({ data: { name: "Admin", email: "admin@x.test", passwordHash: "x", platformRole: "admin" } });
    await recordAudit({ actorId: admin.id, storeId: s.id, action: "store.suspended", targetType: "store", targetId: s.id, after: { reason: "x" } });
    await recordAudit({ actorId: null, storeId: other.id, action: "order.placed", targetType: "order" });
    for (let i = 0; i < AUDIT_PAGE_SIZE + 5; i++) await recordAudit({ actorId: admin.id, action: "user.password_reset", targetType: "User" });

    expect((await listAuditLog({ store: s.slug })).rows.map((r) => r.action)).toEqual(["store.suspended"]);
    expect((await listAuditLog({ store: "no-such-store" })).rows).toEqual([]);
    expect((await listAuditLog({ action: "order." })).rows.map((r) => r.store?.id)).toEqual([other.id]);
    expect((await listAuditLog({ user: "admin@x.test", action: "store.suspended" })).rows).toHaveLength(1);
    const first = await listAuditLog({ action: "user." });
    expect(first.rows).toHaveLength(AUDIT_PAGE_SIZE);
    const second = await listAuditLog({ action: "user.", cursor: first.nextCursor! });
    expect(second.rows).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect((await listAuditLog({ from: toLocalInput(new Date(Date.now() + 3600_000)) })).rows).toEqual([]);
    expect(await listAuditActions()).toEqual(expect.arrayContaining(["order.", "order.placed", "store.suspended", "user."]));
  });

  it("viewing a store as support is recorded", async () => {
    const [s] = await makeStores(1);
    const support = await unscopedDb.user.create({ data: { name: "Support", email: "s@x.test", passwordHash: "x", platformRole: "support" } });
    expect((await openStoreView(support.id, s.id, "orders"))?.currency.code).toBe("SYP");
    expect(await openStoreView(support.id, "nope", "orders")).toBeNull();
    const log = await unscopedDb.auditLog.findMany({ where: { action: "support.store_viewed" } });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actorId: support.id, storeId: s.id, after: { page: "orders" } });
  });
});
