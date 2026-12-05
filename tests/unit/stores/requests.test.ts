import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import {
  StoreRequestError,
  approveStoreRequest,
  countPendingRequests,
  listPendingRequests,
  rejectStoreRequest,
  resubmitStoreRequest,
  storeRequestSchema,
  submitStoreRequest,
  type StoreRequestInput,
} from "@/server/stores/requests";
import { getStorefrontStore } from "@/server/stores/lookup";
import { makeStores } from "../../setup/factories";
import { truncateAll } from "../../setup/db";

let ownerId: string;
let otherId: string;
let adminId: string;
let supportId: string;
let countryId: string;
let currencyId: string;

async function makeUser(tag: string, platformRole: "none" | "support" | "admin" = "none") {
  return unscopedDb.user.create({
    data: { name: tag, email: `${tag}@example.test`, passwordHash: "x", platformRole },
  });
}

function input(over: Partial<StoreRequestInput> = {}): StoreRequestInput {
  return {
    nameAr: "متجر الأحذية",
    slug: "shoes-ali",
    countryId,
    currencyId,
    businessType: "shoes",
    ...over,
  };
}

beforeEach(async () => {
  await truncateAll();
  await makeStores(0); // seeds reference data
  countryId = (await unscopedDb.country.findUniqueOrThrow({ where: { isoCode: "SY" } })).id;
  currencyId = (await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } })).id;
  ownerId = (await makeUser("owner")).id;
  otherId = (await makeUser("other")).id;
  adminId = (await makeUser("admin", "admin")).id;
  supportId = (await makeUser("support", "support")).id;
});

describe("submitStoreRequest", () => {
  it("submits a pending request with the owner as member", async () => {
    const s = await submitStoreRequest(ownerId, input({ slug: "Shoes-Ali" }));
    expect(s).toMatchObject({ slug: "shoes-ali", status: "pending" });
    const plan = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });
    expect(s.planId).toBe(plan.id);
    expect(
      await unscopedDb.storeMember.findFirst({ where: { storeId: s.id, userId: ownerId, role: "owner" } }),
    ).not.toBeNull();
  });

  it("rejects taken, reserved and invalid slugs", async () => {
    await submitStoreRequest(ownerId, input({ slug: "shoes-ali" }));
    await expect(submitStoreRequest(otherId, input({ slug: "SHOES-ALI" }))).rejects.toMatchObject({
      code: "slug_taken",
    });
    await expect(submitStoreRequest(otherId, input({ slug: "admin" }))).rejects.toMatchObject({
      code: "slug_invalid",
    });
    await expect(submitStoreRequest(otherId, input({ slug: "a" }))).rejects.toMatchObject({ code: "slug_invalid" });
  });

  it("maps a slug unique-constraint race to slug_taken", async () => {
    const results = await Promise.allSettled([
      submitStoreRequest(ownerId, input({ slug: "race-shop" })),
      submitStoreRequest(otherId, input({ slug: "race-shop" })),
    ]);
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(StoreRequestError);
    expect(rejected[0].reason.code).toBe("slug_taken");
  });

  it("rejects a currency the country does not allow", async () => {
    const eur = await unscopedDb.currency.create({
      data: {
        code: "EUR", nameAr: "يورو", nameEn: "Euro", symbolAr: "€", symbolEn: "€",
        decimals: 2, symbolPosition: "before",
      },
    });
    await expect(submitStoreRequest(ownerId, input({ currencyId: eur.id }))).rejects.toMatchObject({
      code: "currency_not_allowed",
    });
  });

  it("rejects a disabled currency, a disabled country and an unknown country", async () => {
    await unscopedDb.currency.update({ where: { id: currencyId }, data: { enabled: false } });
    await expect(submitStoreRequest(ownerId, input())).rejects.toMatchObject({ code: "currency_not_allowed" });
    await unscopedDb.currency.update({ where: { id: currencyId }, data: { enabled: true } });
    await unscopedDb.country.update({ where: { id: countryId }, data: { enabled: false } });
    await expect(submitStoreRequest(ownerId, input())).rejects.toMatchObject({ code: "country_invalid" });
    await expect(submitStoreRequest(ownerId, input({ countryId: "nope" }))).rejects.toMatchObject({
      code: "country_invalid",
    });
  });

  it("validates the business type against the database", async () => {
    await expect(submitStoreRequest(ownerId, input({ businessType: "spaceships" }))).rejects.toMatchObject({
      code: "business_type_invalid",
    });
    expect((await submitStoreRequest(ownerId, input({ businessType: "other" }))).businessType).toBe("other");
  });

  it("blocks a second request while one is pending or rejected, but allows another after approval", async () => {
    const s = await submitStoreRequest(ownerId, input());
    await expect(submitStoreRequest(ownerId, input({ slug: "second-shop" }))).rejects.toMatchObject({
      code: "already_has_pending",
    });
    await rejectStoreRequest(adminId, s.id, "no");
    await expect(submitStoreRequest(ownerId, input({ slug: "second-shop" }))).rejects.toMatchObject({
      code: "already_has_pending",
    });
    await resubmitStoreRequest(ownerId, s.id, input());
    await approveStoreRequest(adminId, s.id);
    const second = await submitStoreRequest(ownerId, input({ slug: "second-shop" }));
    expect(second.status).toBe("pending");
  });

  it("validates the input shape", async () => {
    await expect(submitStoreRequest(ownerId, input({ nameAr: "   " }))).rejects.toThrow();
    expect(storeRequestSchema.safeParse(input({ nameAr: "x".repeat(81) })).success).toBe(false);
    expect(storeRequestSchema.safeParse(input({ requestNote: "x".repeat(501) })).success).toBe(false);
    expect(storeRequestSchema.safeParse(input()).success).toBe(true);
  });
});

describe("review transitions", () => {
  it("approve, reject and resubmit follow the allowed transitions and audit", async () => {
    const s = await submitStoreRequest(ownerId, input());
    await rejectStoreRequest(adminId, s.id, "يرجى إضافة وصف");
    await expect(approveStoreRequest(adminId, s.id)).rejects.toThrow();
    const re = await resubmitStoreRequest(ownerId, s.id, input({ requestNote: "تمت الإضافة" }));
    expect(re).toMatchObject({ status: "pending", rejectionReason: null, requestNote: "تمت الإضافة" });
    const a = await approveStoreRequest(adminId, s.id);
    expect(a.status).toBe("active");
    expect(a.approvedById).toBe(adminId);
    expect(a.approvedAt).not.toBeNull();
    const logs = await unscopedDb.auditLog.findMany({ where: { targetId: s.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual([
      "store.requested", "store.rejected", "store.resubmitted", "store.approved",
    ]);
    expect(logs.every((l) => l.storeId === s.id && l.targetType === "store")).toBe(true);
    expect(logs[0].actorId).toBe(ownerId);
    expect(logs[1].actorId).toBe(adminId);
  });

  it("records the client IP hash on every status change when given, and null otherwise", async () => {
    const hash = (ip: string) => createHash("sha256").update(ip + process.env.AUDIT_SALT).digest("hex");
    const s = await submitStoreRequest(ownerId, input(), "203.0.113.1");
    await rejectStoreRequest(adminId, s.id, "no", "203.0.113.2");
    await resubmitStoreRequest(ownerId, s.id, input(), "203.0.113.3");
    await approveStoreRequest(adminId, s.id, "203.0.113.4");
    const logs = await unscopedDb.auditLog.findMany({ where: { targetId: s.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.ipHash)).toEqual([
      hash("203.0.113.1"), hash("203.0.113.2"), hash("203.0.113.3"), hash("203.0.113.4"),
    ]);
    const plain = await submitStoreRequest(otherId, input({ slug: "plain-shop" }), null);
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { targetId: plain.id } });
    expect(log.ipHash).toBeNull();
  });

  it("rejects with a stored reason and requires one", async () => {
    const s = await submitStoreRequest(ownerId, input());
    await expect(rejectStoreRequest(adminId, s.id, "")).rejects.toThrow();
    await expect(rejectStoreRequest(adminId, s.id, "x".repeat(501))).rejects.toThrow();
    const r = await rejectStoreRequest(adminId, s.id, "سبب");
    expect(r).toMatchObject({ status: "rejected", rejectionReason: "سبب" });
  });

  it("non-admins, support and deactivated admins cannot approve or reject", async () => {
    const s = await submitStoreRequest(ownerId, input());
    for (const id of [otherId, supportId, ownerId]) {
      await expect(approveStoreRequest(id, s.id)).rejects.toMatchObject({ code: "forbidden" });
      await expect(rejectStoreRequest(id, s.id, "x")).rejects.toMatchObject({ code: "forbidden" });
    }
    await unscopedDb.user.update({ where: { id: adminId }, data: { deactivatedAt: new Date() } });
    await expect(approveStoreRequest(adminId, s.id)).rejects.toMatchObject({ code: "forbidden" });
    expect((await unscopedDb.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("pending");
  });

  it("a double approve fails the second time with invalid_transition", async () => {
    const s = await submitStoreRequest(ownerId, input());
    const admin2 = await makeUser("admin2", "admin");
    const results = await Promise.allSettled([approveStoreRequest(adminId, s.id), approveStoreRequest(admin2.id, s.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "invalid_transition" });
    await expect(approveStoreRequest(adminId, s.id)).rejects.toMatchObject({ code: "invalid_transition" });
    expect(await unscopedDb.auditLog.count({ where: { targetId: s.id, action: "store.approved" } })).toBe(1);
  });

  it("another owner cannot resubmit someone else's request", async () => {
    const s = await submitStoreRequest(ownerId, input());
    await rejectStoreRequest(adminId, s.id, "no");
    await expect(resubmitStoreRequest(otherId, s.id, input())).rejects.toMatchObject({ code: "not_owner" });
    expect((await unscopedDb.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("rejected");
  });

  it("resubmit only works on rejected stores", async () => {
    const s = await submitStoreRequest(ownerId, input());
    await expect(resubmitStoreRequest(ownerId, s.id, input())).rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("resubmit can change the slug and fields, with uniqueness excluding itself", async () => {
    const s = await submitStoreRequest(ownerId, input({ slug: "first-name" }));
    await submitStoreRequest(otherId, input({ slug: "taken-name" }));
    await rejectStoreRequest(adminId, s.id, "no");
    await expect(resubmitStoreRequest(ownerId, s.id, input({ slug: "taken-name" }))).rejects.toMatchObject({
      code: "slug_taken",
    });
    await expect(resubmitStoreRequest(ownerId, s.id, input({ slug: "www" }))).rejects.toMatchObject({
      code: "slug_invalid",
    });
    const same = await resubmitStoreRequest(ownerId, s.id, input({ slug: "first-name" }));
    expect(same.status).toBe("pending");
    await rejectStoreRequest(adminId, s.id, "again");
    const changed = await resubmitStoreRequest(
      ownerId,
      s.id,
      input({ slug: "New-Name", nameAr: "اسم جديد", nameEn: "New", businessType: "clothing" }),
    );
    expect(changed).toMatchObject({ slug: "new-name", nameAr: "اسم جديد", nameEn: "New", businessType: "clothing" });
  });
});

describe("listPendingRequests and countPendingRequests", () => {
  it("lists pending requests oldest first with the owner", async () => {
    const third = await makeUser("third");
    const a = await submitStoreRequest(ownerId, input({ slug: "first-shop" }));
    const b = await submitStoreRequest(otherId, input({ slug: "second-shop" }));
    const c = await submitStoreRequest(third.id, input({ slug: "third-shop" }));
    await approveStoreRequest(adminId, b.id);
    const list = await listPendingRequests();
    expect(list.map((s) => s.id)).toEqual([a.id, c.id]);
    expect(list[0].owner).toEqual({ id: ownerId, name: "owner", email: "owner@example.test", phone: null });
  });

  it("counts pending requests", async () => {
    expect(await countPendingRequests()).toBe(0);
    const a = await submitStoreRequest(ownerId, input({ slug: "first-shop" }));
    await submitStoreRequest(otherId, input({ slug: "second-shop" }));
    expect(await countPendingRequests()).toBe(2);
    await rejectStoreRequest(adminId, a.id, "no");
    expect(await countPendingRequests()).toBe(1);
  });
});

describe("getStorefrontStore", () => {
  it("storefront lookup maps statuses", async () => {
    const s = await submitStoreRequest(ownerId, input({ slug: "abc-shop" }));
    expect(await getStorefrontStore("abc-shop")).toEqual({ state: "coming_soon" });
    await approveStoreRequest(adminId, s.id);
    const active = await getStorefrontStore("ABC-shop");
    expect(active.state).toBe("active");
    await unscopedDb.store.update({ where: { id: s.id }, data: { status: "suspended" } });
    expect(await getStorefrontStore("abc-shop")).toEqual({ state: "unavailable" });
    expect(await getStorefrontStore("nope-shop")).toEqual({ state: "not_found" });
  });

  it("treats rejected as coming_soon", async () => {
    const s = await submitStoreRequest(ownerId, input({ slug: "rej-shop" }));
    await rejectStoreRequest(adminId, s.id, "no");
    expect(await getStorefrontStore("rej-shop")).toEqual({ state: "coming_soon" });
  });
});
