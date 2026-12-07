import "server-only";
import { scopedDb, unscopedDb } from "@/server/db/client";

export const CHECKLIST_STEPS = ["logo", "brand", "whatsapp", "delivery", "category", "product", "photo"] as const;
export type ChecklistStep = (typeof CHECKLIST_STEPS)[number];

/** Where each step is done in the dashboard (section-relative). */
export const CHECKLIST_LINKS: Record<ChecklistStep, string> = {
  logo: "/more/settings/identity",
  brand: "/more/settings/identity",
  whatsapp: "/more/settings/contact",
  delivery: "/more/settings/delivery",
  category: "/products/categories",
  product: "/products/new",
  photo: "/products",
};

/** Which setup steps the store has completed (computed from its data; nothing is stored). */
export async function getSetupChecklist(storeId: string): Promise<{ step: ChecklistStep; done: boolean }[]> {
  const db = scopedDb(storeId);
  const [store, delivery, categories, products, photos] = await Promise.all([
    unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, select: { logoUrl: true, primaryColor: true, descriptionAr: true, whatsappNumber: true } }),
    db.deliveryMethod.count({ where: { active: true } }),
    db.category.count(),
    db.product.count(),
    db.productImage.count(),
  ]);
  const done: Record<ChecklistStep, boolean> = {
    logo: Boolean(store.logoUrl),
    brand: Boolean(store.primaryColor && store.descriptionAr),
    whatsapp: Boolean(store.whatsappNumber),
    delivery: delivery > 0,
    category: categories > 0,
    product: products > 0,
    photo: photos > 0,
  };
  return CHECKLIST_STEPS.map((step) => ({ step, done: done[step] }));
}
