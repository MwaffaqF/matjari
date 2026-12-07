import { ImageIcon, MessageCircle, Phone, TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { CancelOrder } from "@/components/dashboard/orders/cancel-order";
import { StatusBadge } from "@/components/dashboard/orders/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireStoreAccess } from "@/server/auth/guards";
import { formatDateTime } from "@/server/lib/datetime";
import { localized } from "@/server/lib/localized";
import { formatMoney } from "@/server/lib/money";
import { whatsappUrl } from "@/server/lib/whatsapp";
import { getOrder } from "@/server/orders/manage";
import { sectionPath } from "@/server/routing/urls";
import { changeStatusAction } from "../actions";

type Label = { ar: string; en: string | null };

export default async function OrderPage({ params }: PageProps<"/d/orders/[id]">) {
  const { store } = await requireStoreAccess();
  const { id } = await params;
  const order = await getOrder(store.id, id);
  if (!order) notFound();
  const [t, locale] = await Promise.all([getTranslations("orders"), getLocale()]);
  const lang = locale === "en" ? "en" : "ar";
  const money = (m: number) => formatMoney(m, order.currency, lang);
  const label = (l: Label) => (lang === "en" && l.en ? l.en : l.ar);
  const storeName = localized(store.nameAr, store.nameEn, lang);
  const wa = whatsappUrl(order.customerPhone);
  const waHref = wa
    ? `${wa}?text=${encodeURIComponent(t("whatsappMessage", { name: order.customerName, number: order.orderNumber, store: storeName }))}`
    : null;
  const forward = order.next.filter((s) => s !== "cancelled");

  return (
    <section className="flex flex-col gap-4">
      <a href={sectionPath("dashboard", "/orders")} className="min-h-11 content-center self-start text-sm text-link underline underline-offset-4">
        {t("backToOrders")}
      </a>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-bold tabular-nums">#{order.orderNumber}</h1>
        <StatusBadge status={order.status} className="text-sm" />
        <span className="text-sm text-muted-foreground">{formatDateTime(order.createdAt, lang)}</span>
      </div>

      {forward.length > 0 || order.next.includes("cancelled") ? (
        <Card>
          {order.status === "new" && order.stockWarnings.length > 0 ? (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div className="flex flex-col gap-1">
                <span className="font-medium">{t("stockWarning")}</span>
                {order.stockWarnings.map((w, i) => (
                  <span key={i}>{t("stockLeft", { name: label({ ar: w.nameAr, en: w.nameEn }), count: w.available })}</span>
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {forward.map((to) => (
              <ActionForm key={to} action={changeStatusAction} fields={{ orderId: order.id, to }}>
                <Button type="submit" variant={to === forward[0] ? "brand" : "outline"}>
                  {t(`actions.${to}`)}
                </Button>
              </ActionForm>
            ))}
          </div>
          {order.next.includes("cancelled") ? <CancelOrder orderId={order.id} action={changeStatusAction} /> : null}
        </Card>
      ) : null}
      {order.status === "cancelled" && order.cancelReason ? (
        <p className="rounded-md border p-3 text-sm">
          <span className="font-medium">{t("cancelReason")}: </span>
          {order.cancelReason}
        </p>
      ) : null}

      <Card>
        <h2 className="font-heading text-lg font-bold">{t("customer")}</h2>
        <p className="text-lg">{order.customerName}</p>
        <p dir="ltr" className="self-start font-mono">{order.customerPhone}</p>
        <div className="flex flex-wrap gap-2">
          <a href={`tel:${order.customerPhone}`} className={buttonVariants({ variant: "outline" })}>
            <Phone aria-hidden /> {t("call")}
          </a>
          {waHref ? (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
              <MessageCircle aria-hidden /> {t("whatsapp")}
            </a>
          ) : null}
        </div>
      </Card>

      <Card>
        <h2 className="font-heading text-lg font-bold">{t("delivery")}</h2>
        <p>{label({ ar: order.deliveryMethod.nameAr, en: order.deliveryMethod.nameEn })}</p>
        {order.city ? <p>{label({ ar: order.city.nameAr, en: order.city.nameEn })}</p> : null}
        {order.addressDetails ? <p className="whitespace-pre-line">{order.addressDetails}</p> : null}
        {order.customerNote ? (
          <p className="whitespace-pre-line rounded-md bg-muted p-3 text-sm">
            <span className="font-medium">{t("customerNote")}: </span>
            {order.customerNote}
          </p>
        ) : null}
      </Card>

      <Card>
        <h2 className="font-heading text-lg font-bold">{t("items")}</h2>
        <ul className="flex flex-col divide-y">
          {order.items.map((i) => {
            const snap = (i.attributesSnapshot ?? {}) as { labels?: Label[] };
            return (
              <li key={i.id} className="flex gap-3 py-2">
                <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                  {i.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
                    <img src={i.imageUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <ImageIcon aria-hidden className="size-5 text-muted-foreground" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{label({ ar: i.nameAr, en: i.nameEn })}</span>
                  {snap.labels?.length ? <span className="text-sm text-muted-foreground">{snap.labels.map(label).join(" · ")}</span> : null}
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {i.quantity} × {money(i.discountedUnitMinor)}
                  </span>
                </div>
                <span className="font-medium">{money(i.lineTotalMinor)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="flex flex-col gap-1 border-t pt-2 text-sm">
          <div className="flex justify-between">
            <dt>{t("subtotal")}</dt>
            <dd>{money(order.subtotalMinor)}</dd>
          </div>
          {order.discountMinor > 0 ? (
            <div className="flex justify-between">
              <dt>{t("discount")}</dt>
              <dd>-{money(order.discountMinor)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt>{t("deliveryFee")}</dt>
            <dd>{money(order.deliveryFeeMinor)}</dd>
          </div>
          <div className="flex justify-between text-base font-bold">
            <dt>{t("total")}</dt>
            <dd>{money(order.totalMinor)}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="font-heading text-lg font-bold">{t("history")}</h2>
        <ol className="flex flex-col gap-2 text-sm">
          {order.statusChanges.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <StatusBadge status={c.toStatus} />
              <span className="text-muted-foreground">{formatDateTime(c.createdAt, lang)}</span>
              <span className="text-muted-foreground">· {c.byName ?? (c.byUserId ? t("byStaff") : t("byCustomer"))}</span>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
