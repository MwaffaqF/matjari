"use client";

import { ImageIcon, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { saveOfferAction, type SaveOfferState } from "@/app/(dashboard)/d/(app)/offers/actions";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { ImagePicker } from "@/components/upload/image-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { applyOffer } from "@/lib/offer-math";
import { formatMoney, type MoneyCurrency } from "@/server/lib/money";

type Label = { ar: string; en: string | null };
export type OfferFormProduct = { id: string; nameAr: string; nameEn: string | null; priceMinor: number; coverUrl: string | null; categoryIds: string[] };
export type OfferFormCategory = { id: string; nameAr: string; nameEn: string | null; parentId: string | null };
export type OfferFormValues = {
  id?: string;
  nameAr: string;
  nameEn: string;
  type: "percentage" | "fixed_amount";
  value: string;
  target: "all_products" | "categories" | "products";
  categoryIds: string[];
  productIds: string[];
  startsAt: string;
  endsAt: string;
  occasionAr: string;
  occasionEn: string;
  bannerUrl: string | null;
  showBanner: boolean;
};

const radioCard = "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 has-[:checked]:border-foreground has-[:checked]:ring-1 has-[:checked]:ring-foreground";

/** Create or edit an offer, with a live price preview and the "move these items?" step. */
export function OfferForm({
  values,
  products,
  categories,
  currency,
  lang,
  listHref,
}: {
  values: OfferFormValues;
  products: OfferFormProduct[];
  categories: OfferFormCategory[];
  currency: MoneyCurrency;
  lang: "ar" | "en";
  listHref: string;
}) {
  const t = useTranslations("offers");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [type, setType] = useState(values.type);
  const [value, setValue] = useState(values.value);
  const [target, setTarget] = useState(values.target);
  const [cats, setCats] = useState<string[]>(values.categoryIds);
  const [picked, setPicked] = useState<string[]>(values.productIds);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SaveOfferState>();
  const [pending, start] = useTransition();
  const label = (l: Label) => (lang === "en" && l.en ? l.en : l.ar);
  const money = (m: number) => formatMoney(m, currency, lang);

  const discount = useMemo(() => {
    const digits = value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d.]/g, "");
    const n = Number(digits);
    if (!digits || !Number.isFinite(n) || n <= 0) return null;
    return type === "percentage"
      ? { type, percentOff: Math.min(100, Math.round(n)), amountOffMinor: null }
      : { type, percentOff: null, amountOffMinor: Math.round(n * 10 ** currency.decimals) };
  }, [type, value, currency.decimals]);

  const covered = useMemo(() => {
    if (target === "all_products") return products;
    if (target === "products") return products.filter((p) => picked.includes(p.id));
    const chosen = new Set([...cats, ...categories.filter((c) => c.parentId && cats.includes(c.parentId)).map((c) => c.id)]);
    return products.filter((p) => p.categoryIds.some((c) => chosen.has(c)));
  }, [target, products, picked, cats, categories]);

  const submit = (resolve: "ask" | "move" | "keep") => {
    if (!form.current) return;
    const fd = new FormData(form.current);
    fd.set("resolve", resolve);
    start(async () => {
      const res = await saveOfferAction(fd);
      if (res.status === "saved") {
        router.push(`${listHref}?saved=1`);
        return;
      }
      setState(res);
    });
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit("ask");
  };

  const shown = products.filter((p) => !query || `${p.nameAr} ${p.nameEn ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const topCats = categories.filter((c) => !c.parentId);

  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-5">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <Field id="nameAr" label={t("nameAr")} hint={t("nameHint")}>
        <Input id="nameAr" name="nameAr" defaultValue={values.nameAr} required maxLength={80} aria-describedby="nameAr-hint" />
      </Field>
      <Field id="nameEn" label={t("nameEn")}>
        <Input id="nameEn" name="nameEn" defaultValue={values.nameEn} maxLength={80} dir="ltr" />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("discountType")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["percentage", "fixed_amount"] as const).map((k) => (
            <label key={k} className={radioCard}>
              <input type="radio" name="type" value={k} checked={type === k} onChange={() => setType(k)} className="size-4" />
              {t(`types.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="value" label={type === "percentage" ? t("percentLabel") : t("amountLabel", { currency: lang === "en" ? currency.symbolEn : currency.symbolAr })}>
        <Input id="value" name="value" inputMode="decimal" defaultValue={values.value} onInput={(e) => setValue(e.currentTarget.value)} ref={(el) => { if (el && el.value !== value) setValue(el.value); }} required maxLength={40} dir="ltr" aria-invalid={state?.status === "error" && state.field === "value" ? true : undefined} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("appliesTo")}</legend>
        {(["all_products", "categories", "products"] as const).map((k) => (
          <label key={k} className={radioCard}>
            <input type="radio" name="target" value={k} checked={target === k} onChange={() => setTarget(k)} className="size-4" />
            {t(`targets.${k}`)}
          </label>
        ))}
      </fieldset>

      {target === "categories" ? (
        <fieldset className="flex flex-col gap-1 rounded-xl border p-3">
          <legend className="px-1 text-sm font-medium">{t("chooseCategories")}</legend>
          {categories.length === 0 ? <p className="text-sm text-muted-foreground">{t("noCategories")}</p> : null}
          {topCats.flatMap((c) => [c, ...categories.filter((ch) => ch.parentId === c.id)]).map((c) => (
            <label key={c.id} className={`flex min-h-11 items-center gap-3 ${c.parentId ? "ps-6" : ""}`}>
              <input
                type="checkbox"
                name="categoryIds"
                value={c.id}
                checked={cats.includes(c.id)}
                onChange={(e) => setCats((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))}
                className="size-4 accent-[var(--primary)]"
              />
              {label({ ar: c.nameAr, en: c.nameEn })}
            </label>
          ))}
        </fieldset>
      ) : null}

      {target === "products" ? (
        <fieldset className="flex flex-col gap-2 rounded-xl border p-3">
          <legend className="px-1 text-sm font-medium">{t("chooseProducts", { count: picked.length })}</legend>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchProducts")} aria-label={t("searchProducts")} className="ps-9" />
          </div>
          <div className="flex max-h-80 flex-col overflow-y-auto">
            {picked
              .filter((id) => !shown.some((p) => p.id === id))
              .map((id) => (
                <input key={id} type="hidden" name="productIds" value={id} />
              ))}
            {shown.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  name="productIds"
                  value={p.id}
                  checked={picked.includes(p.id)}
                  onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)))}
                  className="size-4 accent-[var(--primary)]"
                />
                <span className="flex-1">{label({ ar: p.nameAr, en: p.nameEn })}</span>
                <span className="text-sm text-muted-foreground">{money(p.priceMinor)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="startsAt" label={t("startsAt")}>
          <Input id="startsAt" name="startsAt" type="datetime-local" defaultValue={values.startsAt} required />
        </Field>
        <Field id="endsAt" label={t("endsAt")} hint={t("endsAtHint")}>
          <Input id="endsAt" name="endsAt" type="datetime-local" defaultValue={values.endsAt} aria-describedby="endsAt-hint" aria-invalid={state?.status === "error" && state.field === "endsAt" ? true : undefined} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-3 rounded-xl border p-3">
        <legend className="px-1 text-sm font-medium">{t("bannerSection")}</legend>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="showBanner" defaultChecked={values.showBanner} className="size-5 accent-[var(--primary)]" />
          {t("showBanner")}
        </label>
        <Field id="occasionAr" label={t("occasionAr")} hint={t("occasionHint")}>
          <Input id="occasionAr" name="occasionAr" defaultValue={values.occasionAr} maxLength={40} aria-describedby="occasionAr-hint" />
        </Field>
        <Field id="occasionEn" label={t("occasionEn")}>
          <Input id="occasionEn" name="occasionEn" defaultValue={values.occasionEn} maxLength={40} dir="ltr" />
        </Field>
        <ImagePicker kind="banner" name="bannerUrl" label={t("bannerImage")} hint={t("bannerImageHint")} initialUrl={values.bannerUrl} shape="wide" />
      </fieldset>

      <section aria-labelledby="preview-heading" className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-3">
        <h2 id="preview-heading" className="font-medium">
          {t("preview", { count: covered.length })}
        </h2>
        {covered.length === 0 ? <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p> : null}
        <ul className="flex flex-col gap-2">
          {covered.slice(0, 4).map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                {p.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- store image on the storage host
                  <img src={p.coverUrl} alt="" className="size-full object-cover" />
                ) : (
                  <ImageIcon aria-hidden className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="flex-1 truncate text-sm">{label({ ar: p.nameAr, en: p.nameEn })}</span>
              <span className="flex items-baseline gap-2 text-sm">
                <span className="font-bold">{money(applyOffer(p.priceMinor, discount))}</span>
                {discount ? <s className="text-xs text-muted-foreground">{money(p.priceMinor)}</s> : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {state?.status === "conflicts" ? (
        <div role="alertdialog" aria-labelledby="move-title" className="flex flex-col gap-3 rounded-xl border-2 border-accent bg-card p-4">
          <h2 id="move-title" className="font-heading text-lg font-bold">
            {t("moveTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("moveBody")}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {state.conflicts.slice(0, 10).map((c) => (
              <li key={`${c.productId}:${c.offerId}`}>
                {t("moveItem", { product: label({ ar: c.nameAr, en: c.nameEn }), offer: label({ ar: c.offerNameAr, en: c.offerNameEn }) })}
              </li>
            ))}
            {state.conflicts.length > 10 ? <li>{t("moreItems", { count: state.conflicts.length - 10 })}</li> : null}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="brand" disabled={pending} onClick={() => submit("move")}>
              {t("moveYes")}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => submit("keep")}>
              {t("moveNo")}
            </Button>
          </div>
        </div>
      ) : null}

      <FormError error={state?.status === "error" ? state.error : undefined} />
      <Button type="submit" variant="brand" size="lg" disabled={pending}>
        {pending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
