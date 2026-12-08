import "server-only";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { openStoreView, type StoreViewPage } from "@/server/admin/audit";
import { requestClientIp } from "@/server/lib/request-ip";

/** Every page view is written to the audit log. Pages call requirePlatformRole("support") first. */
export async function loadStoreView(actorId: string, storeId: string, page: StoreViewPage, targetId?: string) {
  const store = await openStoreView(actorId, String(storeId).slice(0, 40), page, targetId?.slice(0, 40), await requestClientIp());
  if (!store) notFound();
  const locale = await getLocale();
  return { store, lang: (locale === "en" ? "en" : "ar") as "ar" | "en" };
}
