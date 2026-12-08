"use client";

import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

export type CartItem = { productId: string; variantId: string | null; qty: number };

export const MAX_LINE_QTY = 20;
export const MAX_CART_LINES = 30;

type CartContextValue = {
  items: CartItem[];
  ready: boolean;
  count: number;
  add: (item: CartItem) => void;
  setQty: (productId: string, variantId: string | null, qty: number) => void;
  remove: (productId: string, variantId: string | null) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

const storageKey = (slug: string) => `matjari_cart:${slug}`;
const same = (a: CartItem, productId: string, variantId: string | null) => a.productId === productId && a.variantId === variantId;

function parseCart(raw: string | null): CartItem[] {
  try {
    const list = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((i) => i && typeof i.productId === "string" && Number.isInteger(i.qty) && i.qty > 0)
      .map((i) => ({ productId: i.productId, variantId: typeof i.variantId === "string" ? i.variantId : null, qty: Math.min(i.qty, MAX_LINE_QTY) }))
      .slice(0, MAX_CART_LINES);
  } catch {
    return [];
  }
}

const CHANGE_EVENT = "matjari-cart-change";

function readRaw(slug: string): string {
  try {
    return localStorage.getItem(storageKey(slug)) ?? "[]";
  } catch {
    return memoryCarts.get(slug) ?? "[]";
  }
}

/** Fallback when localStorage is blocked (some private modes): the cart lasts for this visit. */
const memoryCarts = new Map<string, string>();

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** One cart per store, kept in this browser (customers have no account). */
export function CartProvider({ slug, children }: { slug: string; children: ReactNode }) {
  // null on the server and during hydration: the cart is not known yet.
  const raw = useSyncExternalStore(subscribe, () => readRaw(slug), () => null);
  const ready = raw !== null;
  const items = useMemo(() => parseCart(raw), [raw]);

  const update = useCallback(
    (fn: (prev: CartItem[]) => CartItem[]) => {
      const next = JSON.stringify(fn(parseCart(readRaw(slug))));
      try {
        localStorage.setItem(storageKey(slug), next);
      } catch {
        memoryCarts.set(slug, next);
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [slug],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      ready,
      count: items.reduce((n, i) => n + i.qty, 0),
      add: (item) =>
        update((prev) => {
          const existing = prev.find((i) => same(i, item.productId, item.variantId));
          if (existing) return prev.map((i) => (i === existing ? { ...i, qty: Math.min(MAX_LINE_QTY, i.qty + item.qty) } : i));
          return prev.length >= MAX_CART_LINES ? prev : [...prev, { ...item, qty: Math.min(MAX_LINE_QTY, item.qty) }];
        }),
      setQty: (productId, variantId, qty) =>
        update((prev) => prev.map((i) => (same(i, productId, variantId) ? { ...i, qty: Math.max(1, Math.min(MAX_LINE_QTY, qty)) } : i))),
      remove: (productId, variantId) => update((prev) => prev.filter((i) => !same(i, productId, variantId))),
      clear: () => update(() => []),
    }),
    [items, ready, update],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

/** Header button with the number of items; opens the checkout page. */
export function CartButton({ href }: { href: string }) {
  const t = useTranslations("shop");
  const { count } = useCart();
  return (
    <a
      href={href}
      aria-label={t("cartWithCount", { count })}
      className="relative flex size-11 items-center justify-center rounded-md border bg-card text-foreground"
      data-testid="cart-button"
    >
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 ? (
        <span className="absolute -end-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-[var(--store-accent)] text-[var(--store-on-accent)] dark:bg-[var(--store-accent-dark)] dark:text-[var(--store-on-accent-dark)] px-1 text-xs font-bold">
          {count}
        </span>
      ) : null}
    </a>
  );
}

/** Empties the cart once (after an order is placed). */
export function ClearCart() {
  const { ready, clear, count } = useCart();
  useEffect(() => {
    if (ready && count > 0) clear();
  }, [ready, count, clear]);
  return null;
}
