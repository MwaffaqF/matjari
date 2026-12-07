"use server";

import { headers } from "next/headers";
import { requireStoreAccess } from "@/server/auth/guards";
import { getNewOrdersState } from "@/server/orders/alerts";
import { removePushSubscription, savePushSubscription, sendStorePush, type SubscriptionInput } from "@/server/notifications/push";
import { sectionUrl } from "@/server/routing/urls";
import { getTranslations } from "next-intl/server";

/** Polled by the open dashboard: new-order count and the newest new order. */
export async function checkNewOrdersAction() {
  const { store } = await requireStoreAccess();
  return getNewOrdersState(store.id);
}

export async function savePushSubscriptionAction(input: SubscriptionInput): Promise<{ ok: boolean }> {
  const { user, store } = await requireStoreAccess();
  try {
    await savePushSubscription(user.id, store.id, input, (await headers()).get("user-agent"));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function removePushSubscriptionAction(endpoint: string): Promise<void> {
  const { store } = await requireStoreAccess();
  if (typeof endpoint === "string" && endpoint.length <= 1000) await removePushSubscription(store.id, endpoint);
}

/** Sends a test notification to the current member's own browsers. */
export async function testPushAction(): Promise<{ sent: number }> {
  const { user, store } = await requireStoreAccess();
  const t = await getTranslations("alerts");
  const sent = await sendStorePush(
    store.id,
    { title: t("testTitle"), body: t("testBody"), url: sectionUrl("dashboard", "/orders"), tag: "matjari-test" },
    { userId: user.id },
  );
  return { sent };
}
