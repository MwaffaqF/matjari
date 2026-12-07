"use server";

import type { ErrorKey } from "@/lib/form-state";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { priceCart, type CartItemInput, type CartLine } from "@/server/shop/cart";
import { placeOrder, type PlaceOrderInput } from "@/server/shop/orders";
import { getStorefrontStore } from "@/server/stores/lookup";

/** Public: prices a cart against the store's current catalog. */
export async function priceCartAction(slug: string, items: CartItemInput[]): Promise<{ lines: CartLine[]; subtotalMinor: number } | { error: ErrorKey }> {
  try {
    const lookup = await getStorefrontStore(slug);
    if (lookup.state !== "active") return { error: "store_unavailable" };
    return await priceCart(lookup.store.id, items);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
}

/** Public: places an order. `website` is a honeypot field that people never fill in. */
export async function placeOrderAction(
  slug: string,
  input: PlaceOrderInput & { website?: string },
): Promise<{ orderId: string } | { error: ErrorKey; field?: string }> {
  const { website, ...order } = input;
  if (website) return { error: "invalid_input" };
  try {
    const placed = await placeOrder(slug, order, await requestClientIp());
    return { orderId: placed.id };
  } catch (error) {
    const field = error && typeof error === "object" && "field" in error ? String((error as { field?: string }).field ?? "") : "";
    return { error: errorKeyFor(error), ...(field ? { field } : {}) };
  }
}
