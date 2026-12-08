/** Offer price maths shared by the server (pricing, orders) and the browser (previews). */
export type OfferDiscount = { type: "percentage" | "fixed_amount"; percentOff: number | null; amountOffMinor: number | null };

/** Price after the offer, in minor units, never below zero. */
export function applyOffer(priceMinor: number, offer: OfferDiscount | null | undefined): number {
  if (!offer) return priceMinor;
  if (offer.type === "percentage") return Math.max(0, priceMinor - Math.round((priceMinor * (offer.percentOff ?? 0)) / 100));
  return Math.max(0, priceMinor - (offer.amountOffMinor ?? 0));
}
