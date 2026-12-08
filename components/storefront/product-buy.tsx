"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { MAX_LINE_QTY, useCart } from "@/components/storefront/cart";
import { OfferBadge, offerBadgeText } from "@/components/storefront/offer-badge";
import { applyOffer, type OfferDiscount } from "@/lib/offer-math";
import { formatMoney, type MoneyCurrency } from "@/server/lib/money";

type Label = { ar: string; en: string | null };
type Axis = { key: string; label: Label; swatch: boolean; options: { value: string; label: Label }[] };
type Variant = { id: string; values: Record<string, string>; priceMinor: number; inStock: boolean };

const brandBtn =
  "flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[var(--store-brand)] px-6 text-base font-medium text-[var(--store-on-brand)] disabled:opacity-50 dark:bg-[var(--store-brand-dark)] dark:text-[var(--store-on-brand-dark)]";

/** Option picker (size, colour…), quantity and "Add to cart". */
export function ProductBuy({
  productId,
  priceMinor,
  compareAtMinor,
  axes,
  variants,
  inStock,
  currency,
  lang,
  checkoutHref,
  offer,
}: {
  productId: string;
  priceMinor: number;
  compareAtMinor: number | null;
  axes: Axis[];
  variants: Variant[];
  inStock: boolean;
  currency: MoneyCurrency;
  lang: "ar" | "en";
  checkoutHref: string;
  offer: (OfferDiscount & { nameAr: string; nameEn: string | null }) | null;
}) {
  const t = useTranslations("shop");
  const { add } = useCart();
  const [selected, setSelected] = useState<Record<string, string>>(() => {
    // Preselect the only value of single-option axes.
    const s: Record<string, string> = {};
    for (const a of axes) if (a.options.length === 1) s[a.key] = a.options[0].value;
    return s;
  });
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const label = (l: Label) => (lang === "en" && l.en ? l.en : l.ar);

  const hasVariants = variants.length > 0;
  const variant = useMemo(
    () => (hasVariants && axes.every((a) => selected[a.key]) ? variants.find((v) => axes.every((a) => v.values[a.key] === selected[a.key])) : undefined),
    [hasVariants, axes, variants, selected],
  );
  const optionAvailable = (axis: string, value: string) =>
    variants.some((v) => v.inStock && v.values[axis] === value && axes.every((a) => a.key === axis || !selected[a.key] || v.values[a.key] === selected[a.key]));

  const price = variant?.priceMinor ?? priceMinor;
  const missing = hasVariants && !variant;
  const soldOut = hasVariants ? (variant ? !variant.inStock : !inStock) : !inStock;

  const onAdd = () => {
    if (missing || soldOut) return;
    add({ productId, variantId: variant?.id ?? null, qty });
    setAdded(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-2xl font-bold" data-testid="product-price">{formatMoney(applyOffer(price, offer), currency, lang)}</span>
        {offer ? (
          <>
            <s className="text-muted-foreground">{formatMoney(price, currency, lang)}</s>
            <OfferBadge text={offerBadgeText(offer, currency, lang)} />
            <span className="text-sm text-muted-foreground">{lang === "en" && offer.nameEn ? offer.nameEn : offer.nameAr}</span>
          </>
        ) : compareAtMinor && compareAtMinor > price ? (
          <s className="text-muted-foreground">{formatMoney(compareAtMinor, currency, lang)}</s>
        ) : null}
      </p>

      {axes.map((axis) => (
        <fieldset key={axis.key} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{label(axis.label)}</legend>
          <div className="flex flex-wrap gap-2">
            {axis.options.map((o) => {
              const active = selected[axis.key] === o.value;
              const available = optionAvailable(axis.key, o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelected((s) => ({ ...s, [axis.key]: o.value }));
                    setAdded(false);
                  }}
                  className={`flex min-h-11 min-w-11 items-center gap-2 rounded-full border px-4 text-sm ${
                    active ? "border-foreground ring-2 ring-foreground" : "bg-card"
                  } ${available ? "" : "text-muted-foreground line-through"}`}
                >
                  {axis.swatch && /^(#[0-9a-f]{6}|[a-z]{3,20})$/i.test(o.value) ? (
                    <span aria-hidden className="size-4 rounded-full border" style={{ background: o.value }} />
                  ) : null}
                  {label(o.label)}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">{t("quantity")}</span>
        <div className="flex items-center rounded-md border">
          <button type="button" className="flex size-11 items-center justify-center" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t("decrease")}>
            <Minus className="size-4" />
          </button>
          <span className="w-8 text-center tabular-nums" aria-live="polite">{qty}</span>
          <button type="button" className="flex size-11 items-center justify-center" onClick={() => setQty((q) => Math.min(MAX_LINE_QTY, q + 1))} aria-label={t("increase")}>
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      <button type="button" className={brandBtn} onClick={onAdd} disabled={missing || soldOut}>
        {soldOut ? t("soldOut") : missing ? t("chooseOptions") : t("addToCart")}
      </button>
      {added ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
          <span className="flex items-center gap-2">
            <Check className="size-4" aria-hidden /> {t("added")}
          </span>
          <a href={checkoutHref} className="min-h-11 content-center font-medium underline underline-offset-4">
            {t("goToCheckout")}
          </a>
        </div>
      ) : null}
    </div>
  );
}
