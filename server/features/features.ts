import "server-only";
import { scopedDb, unscopedDb } from "@/server/db/client";

export const FEATURE_KEYS = [
  "offers",
  "store_info_page",
  "extra_staff_accounts",
  "remove_matjari_branding",
  "custom_domain",
  "whatsapp_order_notifications",
  "advanced_analytics",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

const isFeatureKey = (v: string): v is FeatureKey => (FEATURE_KEYS as readonly string[]).includes(v);

/** Plan features plus enabled, unexpired per-store add-ons. Unknown keys are ignored. */
export async function getEffectiveFeatures(storeId: string, now: Date = new Date()): Promise<Set<FeatureKey>> {
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { plan: true } });
  const out = new Set<FeatureKey>(store.plan.features.filter(isFeatureKey));
  const addOns = await scopedDb(storeId).storeFeature.findMany({
    where: { enabled: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
  });
  for (const row of addOns) if (isFeatureKey(row.featureKey)) out.add(row.featureKey);
  return out;
}

export async function hasFeature(storeId: string, key: FeatureKey, now?: Date): Promise<boolean> {
  return (await getEffectiveFeatures(storeId, now)).has(key);
}

/** Members allowed with the extra-staff add-on (owner included). */
export const EXTRA_STAFF_LIMIT = 5;

/** Plan staff limit (the owner counts toward it), raised to EXTRA_STAFF_LIMIT by the add-on. */
export async function getStaffLimit(storeId: string, now?: Date): Promise<number> {
  const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { plan: true } });
  const extra = await hasFeature(storeId, "extra_staff_accounts", now);
  return extra ? Math.max(store.plan.staffLimit, EXTRA_STAFF_LIMIT) : store.plan.staffLimit;
}
