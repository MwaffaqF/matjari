"use client";

import { ImageIcon, Minus, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { MAX_LINE_QTY, useCart } from "@/components/storefront/cart";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorKey } from "@/lib/form-state";
import { formatMoney, type MoneyCurrency } from "@/server/lib/money";
import type { PricedCart } from "@/server/shop/cart";
import { placeOrderAction, priceCartAction } from "@/app/(storefront)/s/[slug]/actions";

type Label = { ar: string; en: string | null };
type Method = { id: string; type: "pickup" | "store_delivery" | "courier"; nameAr: string; nameEn: string | null; cities: { cityId: string; feeMinor: number }[] };
type City = { id: string; nameAr: string; nameEn: string };

const brandBtn =
  "flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[var(--store-brand)] px-6 text-base font-medium text-[var(--store-on-brand)] disabled:opacity-50 dark:bg-[var(--store-brand-dark)] dark:text-[var(--store-on-brand-dark)]";

/** Cart review and the one-form checkout: name, phone, delivery method, city/address. */
export function Checkout({
  slug,
  home,
  methods,
  cities,
  currency,
  lang,
}: {
  slug: string;
  home: string;
  methods: Method[];
  cities: City[];
  currency: MoneyCurrency;
  lang: "ar" | "en";
}) {
  const t = useTranslations("shop");
  const cart = useCart();
  const router = useRouter();
  const [priced, setPriced] = useState<PricedCart | null>(null);
  const [priceError, setPriceError] = useState<ErrorKey>();
  const [methodId, setMethodId] = useState(methods.length === 1 ? methods[0].id : "");
  const [cityId, setCityId] = useState("");
  const [error, setError] = useState<{ key: ErrorKey; field?: string }>();
  const [pending, startTransition] = useTransition();
  const label = (l: Label) => (lang === "en" && l.en ? l.en : l.ar);
  const money = (m: number) => formatMoney(m, currency, lang);
  const itemsKey = JSON.stringify(cart.items);

  useEffect(() => {
    if (!cart.ready) return;
    if (cart.items.length === 0) return;
    let cancelled = false;
    priceCartAction(slug, cart.items).then((res) => {
      if (cancelled) return;
      if ("error" in res) setPriceError(res.error);
      else {
        setPriceError(undefined);
        setPriced(res);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-price when the cart contents change
  }, [cart.ready, itemsKey, slug]);

  const method = methods.find((m) => m.id === methodId);
  const methodCities = useMemo(
    () => (method && method.type !== "pickup" ? cities.filter((c) => method.cities.some((mc) => mc.cityId === c.id)) : []),
    [method, cities],
  );
  const fee = method && method.type !== "pickup" ? (method.cities.find((c) => c.cityId === cityId)?.feeMinor ?? null) : 0;
  const blocked = !priced || priced.lines.length === 0 || priced.lines.some((l) => l.status !== "ok");

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (blocked) return;
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await placeOrderAction(slug, {
        name: String(fd.get("name") ?? ""),
        phone: String(fd.get("phone") ?? ""),
        deliveryMethodId: methodId,
        cityId: cityId || null,
        address: String(fd.get("address") ?? ""),
        note: String(fd.get("note") ?? ""),
        items: cart.items,
        locale: lang,
        website: String(fd.get("website") ?? ""),
      });
      if ("orderId" in res) {
        router.push(`${home}/order/${res.orderId}`);
        return;
      }
      setError({ key: res.error, field: res.field });
      if (res.error === "cart_changed") {
        const fresh = await priceCartAction(slug, cart.items);
        if (!("error" in fresh)) setPriced(fresh);
      }
    });
  };

  if (cart.ready && cart.items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
        <p className="text-muted-foreground">{t("cartEmpty")}</p>
        <a href={home} className="min-h-11 content-center font-medium underline underline-offset-4">
          {t("continueShopping")}
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="cart-heading" className="flex flex-col gap-3">
        <h2 id="cart-heading" className="font-heading text-xl font-bold">
          {t("yourCart")}
        </h2>
        <FormError error={priceError} />
        {!priced ? (
          <p className="text-muted-foreground">{t("loading")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {priced.lines.map((l) => (
              <li key={`${l.productId}:${l.variantId ?? ""}`} className="flex gap-3 rounded-xl border bg-card p-2" data-testid="cart-line">
                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                  {l.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
                    <img src={l.imageUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <ImageIcon aria-hidden className="size-6 text-muted-foreground" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-sm font-medium">{label(l.name)}</span>
                  {l.optionLabel.length > 0 ? <span className="text-xs text-muted-foreground">{l.optionLabel.map(label).join(" · ")}</span> : null}
                  {l.status === "unavailable" ? (
                    <span className="text-xs font-medium text-destructive">{t("lineUnavailable")}</span>
                  ) : l.status === "insufficient" ? (
                    <span className="text-xs font-medium text-destructive">{t("lineInsufficient", { count: l.available ?? 0 })}</span>
                  ) : (
                    <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="font-bold">{money(l.lineTotalMinor)}</span>
                      {l.offer ? <s className="text-xs text-muted-foreground">{money(l.unitPriceMinor * l.qty)}</s> : null}
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-md border">
                      <button type="button" className="flex size-11 items-center justify-center" aria-label={t("decrease")} onClick={() => cart.setQty(l.productId, l.variantId, l.qty - 1)}>
                        <Minus className="size-4" />
                      </button>
                      <span className="w-6 text-center tabular-nums">{l.qty}</span>
                      <button
                        type="button"
                        className="flex size-11 items-center justify-center"
                        aria-label={t("increase")}
                        disabled={l.qty >= MAX_LINE_QTY}
                        onClick={() => cart.setQty(l.productId, l.variantId, l.qty + 1)}
                      >
                        <Plus className="size-4" />
                      </button>
                    </div>
                    <button type="button" className="flex size-11 items-center justify-center text-muted-foreground" aria-label={t("remove")} onClick={() => cart.remove(l.productId, l.variantId)}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <h2 className="font-heading text-xl font-bold">{t("yourDetails")}</h2>
        <Field id="name" label={t("name")}>
          <Input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} aria-invalid={error?.field === "name" || undefined} />
        </Field>
        <Field id="phone" label={t("phone")} hint={t("phoneHint")}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required maxLength={30} aria-describedby="phone-hint" aria-invalid={error?.field === "phone" || undefined} />
        </Field>
        {methods.length === 0 ? (
          <p className="rounded-md border p-3 text-sm text-muted-foreground">{t("noDelivery")}</p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t("deliveryMethod")}</legend>
            {methods.map((m) => (
              <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 has-[:checked]:border-foreground">
                <input
                  type="radio"
                  name="deliveryMethodId"
                  value={m.id}
                  checked={methodId === m.id}
                  onChange={() => {
                    setMethodId(m.id);
                    setCityId("");
                  }}
                  className="size-4"
                />
                <span>{label({ ar: m.nameAr, en: m.nameEn })}</span>
              </label>
            ))}
          </fieldset>
        )}
        {method && method.type !== "pickup" ? (
          <>
            <Field id="city" label={t("city")}>
              <NativeSelect id="city" value={cityId} onChange={(e) => setCityId(e.target.value)} required aria-invalid={error?.field === "cityId" || undefined}>
                <option value="">{t("chooseCity")}</option>
                {methodCities.map((c) => {
                  const f = method.cities.find((mc) => mc.cityId === c.id)?.feeMinor ?? 0;
                  return (
                    <option key={c.id} value={c.id}>
                      {label({ ar: c.nameAr, en: c.nameEn })} · {f === 0 ? t("free") : money(f)}
                    </option>
                  );
                })}
              </NativeSelect>
            </Field>
            <Field id="address" label={t("address")}>
              <Textarea id="address" name="address" rows={2} maxLength={300} required aria-invalid={error?.field === "address" || undefined} />
            </Field>
          </>
        ) : null}
        <Field id="note" label={t("note")}>
          <Textarea id="note" name="note" rows={2} maxLength={500} />
        </Field>
        {/* Honeypot: hidden from people, filled in by some bots. */}
        <div aria-hidden className="absolute -start-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="website">Website</label>
          <input id="website" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        {priced && priced.lines.length > 0 ? (
          <dl className="flex flex-col gap-1 rounded-xl border bg-card p-3 text-sm">
            <div className="flex justify-between">
              <dt>{t("subtotal")}</dt>
              <dd>{money(priced.subtotalMinor)}</dd>
            </div>
            {priced.discountMinor > 0 ? (
              <div className="flex justify-between text-link">
                <dt>{t("discount")}</dt>
                <dd data-testid="order-discount">-{money(priced.discountMinor)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt>{t("deliveryFee")}</dt>
              <dd>{fee === null ? "—" : fee === 0 ? t("free") : money(fee)}</dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-bold">
              <dt>{t("total")}</dt>
              <dd data-testid="order-total">{money(priced.itemsTotalMinor + (fee ?? 0))}</dd>
            </div>
          </dl>
        ) : null}

        <FormError error={error?.key} />
        <button type="submit" className={brandBtn} disabled={pending || blocked || !method || methods.length === 0}>
          {pending ? t("placing") : t("placeOrder")}
        </button>
        <p className="text-center text-xs text-muted-foreground">{t("payOnDelivery")}</p>
      </form>
    </div>
  );
}
