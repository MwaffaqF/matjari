"use client";

import { CircleCheck, CircleX, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export type SlugCheckResult =
  | { status: "available"; slug: string }
  | { status: "taken"; slug: string }
  | { status: "invalid"; reason: "length" | "format" | "reserved" };

type SlugStatus = { status: "idle" } | { status: "checking" } | SlugCheckResult;

export type StoreRequestValues = {
  nameAr: string;
  nameEn: string;
  slug: string;
  countryId: string;
  currencyId: string;
  businessType: string;
  requestNote: string;
};

type Props = {
  action: (formData: FormData) => Promise<FormState>;
  checkSlug: (slug: string) => Promise<SlugCheckResult>;
  countries: { id: string; label: string; currencies: { id: string; label: string }[] }[];
  businessTypes: { value: string; label: string }[];
  /** How the server writes a store address: `{prefix}{slug}{suffix}`. */
  slugDisplay: { prefix: string; suffix: string };
  defaults: StoreRequestValues;
  resubmit?: boolean;
};

const DEBOUNCE_MS = 350;

export function StoreRequestForm({ action, checkSlug, countries, businessTypes, slugDisplay, defaults, resubmit }: Props) {
  const t = useTranslations("request");
  const { state, pending, onSubmit } = useServerForm(action);
  const [slug, setSlug] = useState(defaults.slug);
  const [slugStatus, setSlugStatus] = useState<SlugStatus>(defaults.slug ? { status: "checking" } : { status: "idle" });
  const [countryId, setCountryId] = useState(defaults.countryId);
  const [currencyId, setCurrencyId] = useState(defaults.currencyId);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);

  const runCheck = (value: string) => {
    const call = ++latest.current;
    checkSlug(value).then(
      (result) => {
        if (call === latest.current) setSlugStatus(result);
      },
      () => {
        if (call === latest.current) setSlugStatus({ status: "idle" });
      },
    );
  };

  // A prefilled link (a rejected request being edited) is checked once on load.
  useEffect(() => {
    if (defaults.slug) runCheck(defaults.slug);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSlugChange = (value: string) => {
    setSlug(value);
    clearTimeout(timer.current);
    latest.current++;
    if (!value.trim()) {
      setSlugStatus({ status: "idle" });
      return;
    }
    setSlugStatus({ status: "checking" });
    timer.current = setTimeout(() => runCheck(value), DEBOUNCE_MS);
  };

  const onCountryChange = (id: string) => {
    setCountryId(id);
    setCurrencyId(countries.find((c) => c.id === id)?.currencies[0]?.id ?? "");
  };

  const currencies = countries.find((c) => c.id === countryId)?.currencies ?? [];
  const preview = slug.trim().toLowerCase();

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="nameAr" label={t("nameAr")}>
        <Input id="nameAr" name="nameAr" dir="rtl" lang="ar" required maxLength={80} defaultValue={defaults.nameAr} />
      </Field>
      <Field id="nameEn" label={t("nameEn")}>
        <Input id="nameEn" name="nameEn" dir="ltr" lang="en" maxLength={80} defaultValue={defaults.nameEn} className="text-start" />
      </Field>
      <Field
        id="slug"
        label={t("slug")}
        hint={
          <div className="flex flex-col gap-1">
            <span>{t("slugHint")}</span>
            {preview ? (
              <span id="slug-preview" dir="ltr" className="self-start font-medium text-foreground">
                {`${slugDisplay.prefix}${preview}${slugDisplay.suffix}`}
              </span>
            ) : null}
            <SlugStatusText status={slugStatus} />
          </div>
        }
      >
        <Input
          id="slug"
          name="slug"
          dir="ltr"
          required
          maxLength={40}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={slug}
          onChange={(e) => onSlugChange(e.target.value)}
          aria-describedby="slug-hint"
          aria-invalid={slugStatus.status === "taken" || slugStatus.status === "invalid" ? true : undefined}
          className="text-start"
        />
      </Field>
      <Field id="countryId" label={t("country")}>
        <NativeSelect id="countryId" name="countryId" value={countryId} onChange={(e) => onCountryChange(e.target.value)}>
          {countries.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="currencyId" label={t("currency")}>
        <NativeSelect id="currencyId" name="currencyId" value={currencyId} onChange={(e) => setCurrencyId(e.target.value)}>
          {currencies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="businessType" label={t("businessType")}>
        <NativeSelect id="businessType" name="businessType" defaultValue={defaults.businessType}>
          {businessTypes.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="requestNote" label={t("note")}>
        <Textarea id="requestNote" name="requestNote" maxLength={500} rows={3} defaultValue={defaults.requestNote} />
      </Field>
      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{resubmit ? t("resubmit") : t("submit")}</SubmitButton>
    </form>
  );
}

function SlugStatusText({ status }: { status: SlugStatus }) {
  const t = useTranslations("request");
  const content = (() => {
    switch (status.status) {
      case "idle":
        return null;
      case "checking":
        return (
          <>
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {t("slugChecking")}
          </>
        );
      case "available":
        return (
          <>
            <CircleCheck aria-hidden className="size-4 text-green-600 dark:text-green-400" />
            {t("slugAvailable")}
          </>
        );
      case "taken":
        return (
          <>
            <CircleX aria-hidden className="size-4 text-destructive" />
            {t("slugTaken")}
          </>
        );
      case "invalid": {
        const key = status.reason === "length" ? "slugLength" : status.reason === "format" ? "slugFormat" : "slugReserved";
        return (
          <>
            <CircleX aria-hidden className="size-4 text-destructive" />
            {t(key)}
          </>
        );
      }
    }
  })();
  return (
    <span id="slug-status" aria-live="polite" className="flex items-center gap-1.5 empty:hidden">
      {content}
    </span>
  );
}
