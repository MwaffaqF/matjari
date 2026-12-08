import { requirePlatformRole } from "@/server/auth/guards";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StoreView } from "@/components/admin/store-view";
import { StatusBadge } from "@/components/dashboard/orders/status-badge";
import { Card } from "@/components/ui/card";
import { formatDateTime } from "@/server/lib/datetime";
import { formatMoney } from "@/server/lib/money";
import { getOrder } from "@/server/orders/manage";
import { loadStoreView } from "../../load";

type Label = { ar: string; en: string | null };

export default async function ViewOrderPage({ params }: PageProps<"/a/stores/[id]/view/orders/[orderId]">) {
  const user = await requirePlatformRole("support");
  const { id, orderId } = await params;
  const { store, lang } = await loadStoreView(user.id, id, "order", orderId);
  const order = await getOrder(store.id, orderId);
  if (!order) notFound();
  const t = await getTranslations("orders");
  const money = (m: number) => formatMoney(m, order.currency, lang);
  const label = (l: Label) => (lang === "en" && l.en ? l.en : l.ar);
  return (
    <StoreView store={store} tab="orders">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tabular-nums">#{order.orderNumber}</h1>
        <StatusBadge status={order.status} />
        <span className="text-sm text-muted-foreground">{formatDateTime(order.createdAt, lang)}</span>
      </div>
      <Card>
        <h2 className="font-bold">{t("customer")}</h2>
        <p>{order.customerName}</p>
        <p dir="ltr" className="self-start font-mono">{order.customerPhone}</p>
        <p>
          {label({ ar: order.deliveryMethod.nameAr, en: order.deliveryMethod.nameEn })}
          {order.city ? ` · ${label({ ar: order.city.nameAr, en: order.city.nameEn })}` : ""}
        </p>
        {order.addressDetails ? <p className="whitespace-pre-line">{order.addressDetails}</p> : null}
        {order.customerNote ? <p className="rounded-md bg-muted p-2 text-sm">{order.customerNote}</p> : null}
        {order.cancelReason ? <p className="text-sm text-destructive">{t("cancelReason")}: {order.cancelReason}</p> : null}
      </Card>
      <Card>
        <h2 className="font-bold">{t("items")}</h2>
        <ul className="flex flex-col divide-y text-sm">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 py-2">
              <span>
                {label({ ar: i.nameAr, en: i.nameEn })} · {i.quantity} × {money(i.discountedUnitMinor)}
              </span>
              <span>{money(i.lineTotalMinor)}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm">
          {t("subtotal")} {money(order.subtotalMinor)} · {t("discount")} {money(order.discountMinor)} · {t("deliveryFee")} {money(order.deliveryFeeMinor)} ·{" "}
          <b>
            {t("total")} {money(order.totalMinor)}
          </b>
        </p>
      </Card>
      <Card>
        <h2 className="font-bold">{t("history")}</h2>
        <ol className="flex flex-col gap-1 text-sm">
          {order.statusChanges.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <StatusBadge status={c.toStatus} />
              <span className="text-muted-foreground">{formatDateTime(c.createdAt, lang)}</span>
              <span className="text-muted-foreground">{c.byName ?? (c.byUserId ? t("byStaff") : t("byCustomer"))}</span>
            </li>
          ))}
        </ol>
      </Card>
    </StoreView>
  );
}
