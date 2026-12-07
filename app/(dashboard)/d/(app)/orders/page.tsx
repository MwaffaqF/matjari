import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { AlertsCard } from "@/components/dashboard/orders/alerts-card";
import { StatusBadge } from "@/components/dashboard/orders/status-badge";
import { getVapidPublicKey } from "@/server/notifications/push";
import { cn } from "@/lib/utils";
import { requireStoreAccess } from "@/server/auth/guards";
import { formatMoney } from "@/server/lib/money";
import { formatDateTime } from "@/server/lib/datetime";
import { countNewOrders, listOrders, ORDER_TABS, type OrderTab } from "@/server/orders/manage";
import { sectionPath, sectionPrefix } from "@/server/routing/urls";
import { getStoreSettings } from "@/server/stores/settings";

export default async function OrdersPage({ searchParams }: PageProps<"/d/orders">) {
  const { store } = await requireStoreAccess();
  const sp = await searchParams;
  const tab: OrderTab = (ORDER_TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as OrderTab) : "open";
  const [t, locale, settings, orders, newCount, vapidPublicKey] = await Promise.all([
    getTranslations("orders"),
    getLocale(),
    getStoreSettings(store.id),
    listOrders(store.id, tab),
    countNewOrders(store.id),
    getVapidPublicKey(),
  ]);
  const lang = locale === "en" ? "en" : "ar";
  const Chevron = lang === "ar" ? ChevronLeft : ChevronRight;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
      <AlertsCard basePath={sectionPrefix("dashboard")} vapidPublicKey={vapidPublicKey} />
      <nav aria-label={t("tabsLabel")} className="flex gap-2 overflow-x-auto">
        {ORDER_TABS.map((key) => (
          <a
            key={key}
            href={sectionPath("dashboard", key === "open" ? "/orders" : `/orders?tab=${key}`)}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm",
              tab === key ? "border-transparent bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {t(`tabs.${key}`)}
            {key === "open" && newCount > 0 ? (
              <span className="rounded-full bg-accent px-2 text-xs font-bold text-accent-foreground">{t("newCount", { count: newCount })}</span>
            ) : null}
          </a>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">{t(`empty.${tab}`)}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map((o) => (
            <li key={o.id}>
              <a
                href={sectionPath("dashboard", `/orders/${o.id}`)}
                className={cn("flex items-center gap-3 rounded-xl border bg-card p-3 hover:bg-muted", o.status === "new" && "border-accent")}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold tabular-nums">#{o.orderNumber}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <span className="truncate">{o.customerName}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(o.createdAt, lang)} · {t("itemCount", { count: o.itemCount })}
                  </span>
                </div>
                <span className="font-bold">{formatMoney(o.totalMinor, settings.currency, lang)}</span>
                <Chevron aria-hidden className="size-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
