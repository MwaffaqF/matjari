"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export type ProductFormValues = {
  id?: string;
  productTypeId: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  price: string;
  compareAt: string;
  sku: string;
  categoryIds: string[];
  status: "draft" | "active" | "hidden";
  featured: boolean;
  trackStock: boolean;
  stockQuantity: string;
};

export function ProductForm({
  values,
  types,
  categories,
  currencySymbol,
  action,
}: {
  values: ProductFormValues;
  types: { id: string; name: string }[];
  categories: { id: string; name: string; child: boolean }[];
  currencySymbol: string;
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("catalog");
  const { state, pending, onSubmit } = useServerForm(action);
  const [track, setTrack] = useState(values.trackStock);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <Field id="productTypeId" label={t("productType")}>
        <NativeSelect id="productTypeId" name="productTypeId" defaultValue={values.productTypeId}>
          {types.map((ty) => (
            <option key={ty.id} value={ty.id}>
              {ty.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="nameAr" label={t("nameAr")}>
        <Input id="nameAr" name="nameAr" required maxLength={120} defaultValue={values.nameAr} />
      </Field>
      <Field id="nameEn" label={t("nameEn")}>
        <Input id="nameEn" name="nameEn" dir="ltr" maxLength={120} defaultValue={values.nameEn} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="price" label={`${t("price")} (${currencySymbol})`}>
          <Input id="price" name="price" dir="ltr" inputMode="decimal" required defaultValue={values.price} />
        </Field>
        <Field id="compareAt" label={t("compareAt")} hint={t("compareAtHint")}>
          <Input id="compareAt" name="compareAt" dir="ltr" inputMode="decimal" defaultValue={values.compareAt} aria-describedby="compareAt-hint" />
        </Field>
      </div>
      <Field id="descriptionAr" label={t("descriptionAr")}>
        <Textarea id="descriptionAr" name="descriptionAr" rows={4} maxLength={3000} defaultValue={values.descriptionAr} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t("productCategories")}</legend>
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noCategoriesYet")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                <input type="checkbox" name="categoryIds" value={c.id} defaultChecked={values.categoryIds.includes(c.id)} className="size-4 accent-[var(--primary)]" />
                <span className="text-sm">{c.child ? `— ${c.name}` : c.name}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <Field id="status" label={t("statusLabel")}>
        <NativeSelect id="status" name="status" defaultValue={values.status}>
          <option value="active">{t("status.active")}</option>
          <option value="draft">{t("status.draft")}</option>
          <option value="hidden">{t("status.hidden")}</option>
        </NativeSelect>
      </Field>

      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="trackStock" checked={track} onChange={(e) => setTrack(e.target.checked)} className="size-5 accent-[var(--primary)]" />
        <span>{t("trackStock")}</span>
      </label>
      {track ? (
        <Field id="stockQuantity" label={t("stockQuantity")}>
          <Input id="stockQuantity" name="stockQuantity" type="number" min={0} max={1000000} dir="ltr" inputMode="numeric" defaultValue={values.stockQuantity} />
        </Field>
      ) : null}

      <details className="group rounded-xl border bg-card p-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium">
          {t("moreOptions")}
          <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 flex flex-col gap-4">
          <Field id="descriptionEn" label={t("descriptionEn")}>
            <Textarea id="descriptionEn" name="descriptionEn" dir="ltr" rows={4} maxLength={3000} defaultValue={values.descriptionEn} />
          </Field>
          <Field id="sku" label={t("sku")}>
            <Input id="sku" name="sku" dir="ltr" maxLength={64} defaultValue={values.sku} />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="featured" defaultChecked={values.featured} className="size-5 accent-[var(--primary)]" />
            <span>{t("featured")}</span>
          </label>
        </div>
      </details>

      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
