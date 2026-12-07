import "server-only";
import { createTranslator } from "next-intl";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { formatMoney } from "@/server/lib/money";
import { sendStorePush } from "@/server/notifications/push";
import { sectionUrl } from "@/server/routing/urls";

/** What the dashboard polls: how many orders are new, and the newest one. */
export async function getNewOrdersState(storeId: string) {
  const db = scopedDb(storeId);
  const [count, latest] = await Promise.all([
    db.order.count({ where: { status: "new" } }),
    db.order.findFirst({ where: { status: "new" }, orderBy: [{ orderNumber: "desc" }], select: { id: true, orderNumber: true, customerName: true } }),
  ]);
  return { count, latest };
}

/** Push notification for a new order, in the store's language, to every member's saved browser. */
export async function notifyNewOrder(storeId: string, orderId: string): Promise<void> {
  try {
    const store = await unscopedDb.store.findUniqueOrThrow({ where: { id: storeId }, include: { currency: true } });
    const order = await scopedDb(storeId).order.findFirst({
      where: { id: orderId },
      select: { orderNumber: true, customerName: true, totalMinor: true },
    });
    if (!order) return;
    const locale = store.defaultLocale === "en" ? "en" : "ar";
    // Built from the message files directly: this runs after the response, outside the request.
    const t = createTranslator({ locale, messages: locale === "en" ? en : ar, namespace: "alerts" });
    await sendStorePush(storeId, {
      title: t("pushTitle", { number: order.orderNumber }),
      body: t("pushBody", { name: order.customerName, total: formatMoney(order.totalMinor, store.currency, locale) }),
      url: sectionUrl("dashboard", `/orders/${orderId}`),
      tag: `order-${orderId}`,
    });
  } catch (error) {
    console.error("new order notification failed", error);
  }
}
