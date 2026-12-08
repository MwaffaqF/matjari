import { formatMoney, type MoneyCurrency } from "@/server/lib/money";

/** "-20%" or "-5,000 ل.س" in the store's accent colour. */
export function offerBadgeText(offer: { type: "percentage" | "fixed_amount"; percentOff: number | null; amountOffMinor: number | null }, currency: MoneyCurrency, lang: "ar" | "en"): string {
  return offer.type === "percentage" ? `-${offer.percentOff}%` : `-${formatMoney(offer.amountOffMinor ?? 0, currency, lang)}`;
}

export function OfferBadge({ text, className }: { text: string; className?: string }) {
  return (
    <span dir="ltr" className={`rounded-full bg-[var(--store-accent)] text-[var(--store-on-accent)] dark:bg-[var(--store-accent-dark)] dark:text-[var(--store-on-accent-dark)] px-2 py-0.5 text-xs font-bold ${className ?? ""}`} data-testid="offer-badge">
      {text}
    </span>
  );
}
