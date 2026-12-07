import { CircleCheck, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ClearCart } from "@/components/storefront/cart";
import { StoreShell } from "@/components/storefront/store-shell";
import { formatMoney } from "@/server/lib/money";
import { localized } from "@/server/lib/localized";
import { whatsappUrl } from "@/server/lib/whatsapp";
import { getOrderConfirmation } from "@/server/shop/orders";
import { loadActiveStore } from "../../store-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shop");
  return { title: t("confirmedTitle"), robots: { index: false } };
}

/** Shows only the last digits of the phone number: the page is reachable by its link. */
function maskPhone(phone: string): string {
  const masked = phone.length <= 4 ? phone : `${"•".repeat(phone.length - 4)}${phone.slice(-4)}`;
  return `\u2066${masked}\u2069`;
}

export default async function OrderConfirmedPage({ params }: PageProps<"/s/[slug]/order/[id]">) {
  const { slug, id } = await params;
  const { store, home, shell, currency, lang } = await loadActiveStore(slug);
  const order = await getOrderConfirmation(store.id, id);
  if (!order) notFound();
  const t = await getTranslations("shop");
  const storeName = localized(store.nameAr, store.nameEn, lang);
  const wa = whatsappUrl(store.whatsappNumber);
  const waHref = wa ? `${wa}?text=${encodeURIComponent(t("whatsappOrderMessage", { number: order.orderNumber, store: storeName }))}` : null;

  return (
    <StoreShell {...shell}>
      <ClearCart />
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 py-6 text-center">
        <CircleCheck aria-hidden className="size-14 text-[var(--store-brand)] dark:text-[var(--store-brand-dark)]" />
        <h2 className="font-heading text-2xl font-bold">{t("confirmedTitle")}</h2>
        <p className="text-lg">
          {t("orderNumber")} <span className="font-bold tabular-nums" data-testid="order-number">#{order.orderNumber}</span>
        </p>
        <p className="text-muted-foreground">{t("totalIs", { total: formatMoney(order.totalMinor, currency, lang) })}</p>
        <p>{t("nextSteps", { phone: maskPhone(order.customerPhone) })}</p>
        {waHref ? (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#25D366] px-6 text-base font-medium text-black"
          >
            <MessageCircle className="size-5" aria-hidden /> {t("messageStore")}
          </a>
        ) : null}
        <a href={home} className="min-h-11 content-center font-medium underline underline-offset-4">
          {t("continueShopping")}
        </a>
      </div>
    </StoreShell>
  );
}
