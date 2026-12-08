import { requirePlatformRole } from "@/server/auth/guards";
import { getTranslations } from "next-intl/server";
import { StoreView } from "@/components/admin/store-view";
import { StatusBadge } from "@/components/dashboard/orders/status-badge";
import { formatDateTime } from "@/server/lib/datetime";
import { formatMoney } from "@/server/lib/money";
import { listOrders, ORDER_TABS, type OrderTab } from "@/server/orders/manage";
import { sectionPath } from "@/server/routing/urls";
import { loadStoreView } from "../load";

export default async function ViewOrdersPage({ params, searchParams }: PageProps<"/a/stores/[id]/view/orders">) {
  const user = await requirePlatformRole("support");
  const { id } = await params;
  const sp = await searchParams;
  const { store, lang } = await loadStoreView(user.id, id, "orders");
  const tab: OrderTab = (ORDER_TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as OrderTab) : "open";
  const [t, orders] = await Promise.all([getTranslations("orders"), listOrders(store.id, tab)]);
  const base = sectionPath("admin", `/stores/${store.id}/view/orders`);
  return (
    <StoreView store={store} tab="orders">
      <nav className="flex gap-2">
        {ORDER_TABS.map((k) => (
          <a key={k} href={k === "open" ? base : `${base}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`min-h-11 content-center rounded-full border px-4 text-sm ${tab === k ? "bg-muted font-bold" : ""}`}>
            {t(`tabs.${k}`)}
          </a>
        ))}
      </nav>
      {orders.length === 0 ? <p className="py-6 text-center text-muted-foreground">{t(`empty.${tab}`)}</p> : null}
      <ul className="flex flex-col gap-2">
        {orders.map((o) => (
          <li key={o.id}>
            <a href={`${base}/${o.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 hover:bg-muted">
              <span className="flex flex-1 flex-col gap-1">
                <span className="flex items-center gap-2">
                  <span className="font-bold tabular-nums">#{o.orderNumber}</span>
                  <StatusBadge status={o.status} />
                </span>
                <span>{o.customerName}</span>
                <span className="text-xs text-muted-foreground">{formatDateTime(o.createdAt, lang)}</span>
              </span>
              <span className="font-bold">{formatMoney(o.totalMinor, store.currency, lang)}</span>
            </a>
          </li>
        ))}
      </ul>
    </StoreView>
  );
}
