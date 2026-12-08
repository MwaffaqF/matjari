import { formatMoney, type MoneyCurrency } from "@/server/lib/money";

/** "-20%" or "-5,000 ل.س" in the gold offer colour. */
export function offerBadgeText(offer: { type: "percentage" | "fixed_amount"; percentOff: number | null; amountOffMinor: number | null }, currency: MoneyCurrency, lang: "ar" | "en"): string {
  return offer.type === "percentage" ? `-${offer.percentOff}%` : `-${formatMoney(offer.amountOffMinor ?? 0, currency, lang)}`;
}

export function OfferBadge({ text, className }: { text: string; className?: string }) {
  return (
    <span dir="ltr" className={`rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-foreground ${className ?? ""}`} data-testid="offer-badge">
      {text}
    </span>
  );
}
