import "server-only";
import { z } from "zod";
import { recordAudit } from "@/server/audit/audit";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { parseMoneyInput } from "@/server/lib/money";

export type DeliveryErrorCode = "fee_invalid" | "city_invalid" | "not_found";

export class DeliveryError extends Error {
  constructor(
    public readonly code: DeliveryErrorCode,
    public readonly field?: string,
  ) {
    super(code);
    this.name = "DeliveryError";
  }
}

export const DELIVERY_TYPES = ["pickup", "store_delivery", "courier"] as const;
export type DeliveryTypeKey = (typeof DELIVERY_TYPES)[number];

export const deliveryMethodInputSchema = z.object({
  id: z.string().min(1).optional(),
  type: z.enum(DELIVERY_TYPES),
  nameAr: z.string().trim().min(1).max(60),
  nameEn: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => (v ? v : null)),
  active: z.boolean(),
  cities: z.array(z.object({ cityId: z.string().min(1), fee: z.string().max(40) })).max(100),
});

export type DeliveryMethodInput = z.input<typeof deliveryMethodInputSchema>;

/** Delivery methods of the store with their city fees, the country's enabled cities and the currency. */
export async function getDeliverySettings(storeId: string) {
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } });
  const db = scopedDb(storeId);
  const [methods, cities] = await Promise.all([
    db.deliveryMethod.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { storeCities: { select: { cityId: true, feeMinor: true } } },
    }),
    unscopedDb.city.findMany({
      where: { countryId: store.countryId, enabled: true },
      orderBy: [{ sortOrder: "asc" }, { nameAr: "asc" }],
    }),
  ]);
  return {
    methods: methods.map(({ storeCities, ...m }) => ({ ...m, cities: storeCities })),
    cities,
    currency: store.currency,
  };
}

/** Strips a trailing/leading currency symbol or code before money parsing ("5000 ل.س", "SYP 5000"). */
function stripCurrency(input: string, symbols: string[]): string {
  let s = input.trim();
  for (const sym of symbols.filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (s.startsWith(sym)) s = s.slice(sym.length);
    if (s.endsWith(sym)) s = s.slice(0, -sym.length);
  }
  return s.trim();
}

/**
 * Creates or updates one delivery method with its city fees, in one transaction. `storeId` comes
 * from requireStoreAccess(). Methods are never deleted (orders reference them): set active=false.
 */
export async function saveDeliveryMethod(
  actorId: string,
  storeId: string,
  input: DeliveryMethodInput,
  ip?: string | null,
): Promise<{ id: string }> {
  const data = deliveryMethodInputSchema.parse(input);
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } });
  const allowed = new Set(
    (await unscopedDb.city.findMany({ where: { countryId: store.countryId, enabled: true }, select: { id: true } })).map((c) => c.id),
  );
  const symbols = [store.currency.symbolAr, store.currency.symbolEn, store.currency.code];
  const fees =
    data.type === "pickup"
      ? []
      : data.cities.map(({ cityId, fee }) => {
          if (!allowed.has(cityId)) throw new DeliveryError("city_invalid", cityId);
          const feeMinor = parseMoneyInput(stripCurrency(fee, symbols), store.currency.decimals);
          if (feeMinor === null) throw new DeliveryError("fee_invalid", cityId);
          return { cityId, feeMinor };
        });
  if (new Set(fees.map((f) => f.cityId)).size !== fees.length) throw new DeliveryError("city_invalid");

  const db = scopedDb(storeId);
  const saved = await db.$transaction(async (tx) => {
    const fields = { type: data.type, nameAr: data.nameAr, nameEn: data.nameEn, active: data.active };
    let id = data.id;
    if (id) {
      const res = await tx.deliveryMethod.updateMany({ where: { id }, data: fields });
      if (res.count === 0) throw new DeliveryError("not_found");
      await tx.storeCity.deleteMany({ where: { deliveryMethodId: id } });
    } else {
      id = (await tx.deliveryMethod.create({ data: fields })).id;
    }
    if (fees.length > 0) {
      await tx.storeCity.createMany({ data: fees.map((f) => ({ deliveryMethodId: id!, cityId: f.cityId, feeMinor: f.feeMinor })) });
    }
    return { id };
  });

  await recordAudit({
    actorId,
    storeId,
    action: "store.delivery_updated",
    targetType: "delivery_method",
    targetId: saved.id,
    after: { ...data, cities: fees },
    ip: ip ?? undefined,
  });
  return saved;
}
