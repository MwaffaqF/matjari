import "server-only";
import { z } from "zod";
import type { Store, User } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit";
import { AuthError } from "@/server/auth/errors";
import { unscopedDb } from "@/server/db/client";
import { validateSlug } from "@/server/lib/slug";

export type StoreRequestErrorCode =
  | "slug_taken"
  | "slug_invalid"
  | "currency_not_allowed"
  | "country_invalid"
  | "business_type_invalid"
  | "already_has_pending"
  | "invalid_transition"
  | "not_owner";

/** Expected store-request failure. `code` is safe to map to a user-facing message. */
export class StoreRequestError extends Error {
  readonly code: StoreRequestErrorCode;

  constructor(code: StoreRequestErrorCode) {
    super(code);
    this.name = "StoreRequestError";
    this.code = code;
  }
}

/** Form-shape validation. Whether businessType/country/currency/slug are acceptable is checked against the DB. */
export const storeRequestSchema = z.object({
  nameAr: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().max(80).optional(),
  slug: z.string(),
  countryId: z.string(),
  currencyId: z.string(),
  businessType: z.string().min(1),
  requestNote: z.string().trim().max(500).optional(),
});

export type StoreRequestInput = z.input<typeof storeRequestSchema>;

const rejectionReasonSchema = z.string().trim().min(1).max(500);

type ParsedInput = z.output<typeof storeRequestSchema>;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/** Validates everything that needs the database and returns the normalized slug. */
async function validateRequest(input: ParsedInput): Promise<string> {
  const slug = validateSlug(input.slug);
  if (!slug.ok) throw new StoreRequestError("slug_invalid");

  if (input.businessType !== "other") {
    const type = await unscopedDb.productType.findUnique({ where: { key: input.businessType } });
    if (!type) throw new StoreRequestError("business_type_invalid");
  }

  const country = await unscopedDb.country.findUnique({
    where: { id: input.countryId },
    include: { currencies: { where: { id: input.currencyId }, select: { id: true, enabled: true } } },
  });
  if (!country || !country.enabled) throw new StoreRequestError("country_invalid");
  const currency = country.currencies[0];
  if (!currency || !currency.enabled) throw new StoreRequestError("currency_not_allowed");

  return slug.slug;
}

function storeFields(input: ParsedInput, slug: string) {
  return {
    slug,
    nameAr: input.nameAr,
    nameEn: input.nameEn || null,
    businessType: input.businessType,
    requestNote: input.requestNote || null,
    countryId: input.countryId,
    currencyId: input.currencyId,
  };
}

export async function submitStoreRequest(
  userId: string,
  rawInput: StoreRequestInput,
  ip?: string | null,
): Promise<Store> {
  const input = storeRequestSchema.parse(rawInput);
  const slug = await validateRequest(input);

  const blocking = await unscopedDb.storeMember.findFirst({
    where: { userId, role: "owner", store: { status: { in: ["pending", "rejected"] } } },
    select: { id: true },
  });
  if (blocking) throw new StoreRequestError("already_has_pending");

  if (await unscopedDb.store.findUnique({ where: { slug }, select: { id: true } })) {
    throw new StoreRequestError("slug_taken");
  }
  const plan = await unscopedDb.plan.findFirstOrThrow({ where: { isDefault: true } });

  let store: Store;
  try {
    store = await unscopedDb.$transaction(async (tx) => {
      const created = await tx.store.create({
        data: { ...storeFields(input, slug), status: "pending", planId: plan.id },
      });
      await tx.storeMember.create({ data: { userId, storeId: created.id, role: "owner" } });
      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new StoreRequestError("slug_taken");
    throw error;
  }

  await recordAudit({
    actorId: userId,
    storeId: store.id,
    action: "store.requested",
    targetType: "store",
    targetId: store.id,
    after: { slug: store.slug, status: store.status },
    ip: ip ?? undefined,
  });
  return store;
}

export async function resubmitStoreRequest(
  userId: string,
  storeId: string,
  rawInput: StoreRequestInput,
  ip?: string | null,
): Promise<Store> {
  const input = storeRequestSchema.parse(rawInput);
  const member = await unscopedDb.storeMember.findUnique({ where: { userId_storeId: { userId, storeId } } });
  if (!member || member.role !== "owner") throw new StoreRequestError("not_owner");

  const slug = await validateRequest(input);
  const clash = await unscopedDb.store.findFirst({ where: { slug, id: { not: storeId } }, select: { id: true } });
  if (clash) throw new StoreRequestError("slug_taken");

  let count: number;
  try {
    ({ count } = await unscopedDb.store.updateMany({
      where: { id: storeId, status: "rejected" },
      data: { ...storeFields(input, slug), status: "pending", rejectionReason: null },
    }));
  } catch (error) {
    if (isUniqueViolation(error)) throw new StoreRequestError("slug_taken");
    throw error;
  }
  if (count === 0) throw new StoreRequestError("invalid_transition");

  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId } });
  await recordAudit({
    actorId: userId,
    storeId,
    action: "store.resubmitted",
    targetType: "store",
    targetId: storeId,
    before: { status: "rejected" },
    after: { slug: store.slug, status: store.status },
    ip: ip ?? undefined,
  });
  return store;
}

async function requirePlatformAdmin(userId: string): Promise<void> {
  const user = await unscopedDb.user.findUnique({ where: { id: userId } });
  if (!user || user.platformRole !== "admin" || user.deactivatedAt) throw new AuthError("forbidden");
}

export async function approveStoreRequest(adminId: string, storeId: string, ip?: string | null): Promise<Store> {
  await requirePlatformAdmin(adminId);
  const { count } = await unscopedDb.store.updateMany({
    where: { id: storeId, status: "pending" },
    data: { status: "active", approvedAt: new Date(), approvedById: adminId },
  });
  if (count === 0) throw new StoreRequestError("invalid_transition");
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId } });
  await recordAudit({
    actorId: adminId,
    storeId,
    action: "store.approved",
    targetType: "store",
    targetId: storeId,
    before: { status: "pending" },
    after: { status: "active" },
    ip: ip ?? undefined,
  });
  return store;
}

export async function rejectStoreRequest(
  adminId: string,
  storeId: string,
  reason: string,
  ip?: string | null,
): Promise<Store> {
  await requirePlatformAdmin(adminId);
  const rejectionReason = rejectionReasonSchema.parse(reason);
  const { count } = await unscopedDb.store.updateMany({
    where: { id: storeId, status: "pending" },
    data: { status: "rejected", rejectionReason },
  });
  if (count === 0) throw new StoreRequestError("invalid_transition");
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId } });
  await recordAudit({
    actorId: adminId,
    storeId,
    action: "store.rejected",
    targetType: "store",
    targetId: storeId,
    before: { status: "pending" },
    after: { status: "rejected", rejectionReason },
    ip: ip ?? undefined,
  });
  return store;
}

export async function listPendingRequests(): Promise<
  Array<Store & { owner: Pick<User, "id" | "name" | "email" | "phone"> }>
> {
  const stores = await unscopedDb.store.findMany({
    where: { status: "pending" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      members: {
        where: { role: "owner" },
        take: 1,
        select: { user: { select: { id: true, name: true, email: true, phone: true } } },
      },
    },
  });
  return stores.flatMap(({ members, ...store }) =>
    members[0] ? [{ ...store, owner: members[0].user }] : [],
  );
}

export async function countPendingRequests(): Promise<number> {
  return unscopedDb.store.count({ where: { status: "pending" } });
}
