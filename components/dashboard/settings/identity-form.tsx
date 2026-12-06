"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { ImagePicker } from "@/components/upload/image-picker";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";
import { BRAND_PRESETS, DEFAULT_STORE_BRAND, HEX_COLOR, deriveBrandPalette } from "@/server/lib/color";
import { SaveStatus } from "./save-status";

export type IdentityValues = {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  primaryColor: string | null;
  defaultLocale: "ar" | "en";
  logoUrl: string | null;
  coverUrl: string | null;
};

export function IdentityForm({ values, action }: { values: IdentityValues; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("settings");
  const { state, pending, onSubmit } = useServerForm(action);
  const [color, setColor] = useState(values.primaryColor ?? DEFAULT_STORE_BRAND);
  const [name, setName] = useState(values.nameAr);
  const [logo, setLogo] = useState(values.logoUrl);
  const valid = HEX_COLOR.test(color);
  const palette = deriveBrandPalette(valid ? color : DEFAULT_STORE_BRAND);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <Field id="nameAr" label={t("nameAr")}>
        <Input id="nameAr" name="nameAr" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="nameEn" label={t("nameEn")}>
        <Input id="nameEn" name="nameEn" dir="ltr" maxLength={80} defaultValue={values.nameEn} />
      </Field>
      <Field id="descriptionAr" label={t("descriptionAr")}>
        <Textarea id="descriptionAr" name="descriptionAr" rows={3} maxLength={500} defaultValue={values.descriptionAr} />
      </Field>
      <Field id="descriptionEn" label={t("descriptionEn")}>
        <Textarea id="descriptionEn" name="descriptionEn" dir="ltr" rows={3} maxLength={500} defaultValue={values.descriptionEn} />
      </Field>

      <ImagePicker kind="logo" name="logoUrl" label={t("logo")} hint={t("logoHint")} initialUrl={values.logoUrl} onChange={setLogo} />
      <ImagePicker kind="cover" name="coverUrl" label={t("cover")} hint={t("coverHint")} initialUrl={values.coverUrl} shape="wide" />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">{t("brandColor")}</legend>
        <div className="grid grid-cols-4 gap-3">
          {BRAND_PRESETS.map((p) => {
            const selected = color.toUpperCase() === p.hex;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => setColor(p.hex)}
                aria-pressed={selected}
                className="flex flex-col items-center gap-1 rounded-md p-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className="flex size-11 items-center justify-center rounded-full border"
                  style={{ backgroundColor: p.hex, color: deriveBrandPalette(p.hex).light.onBrand }}
                >
                  {selected ? <Check aria-hidden className="size-5" /> : null}
                </span>
                {t(`presets.${p.key}`)}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label={t("customColor")}
            value={valid ? color : DEFAULT_STORE_BRAND}
            onChange={(e) => setColor(e.target.value.toUpperCase())}
            className="h-11 w-14 cursor-pointer rounded-md border border-input bg-card"
          />
          <Input
            name="primaryColor"
            dir="ltr"
            aria-label={t("customColor")}
            aria-invalid={!valid}
            value={color}
            onChange={(e) => setColor(e.target.value.trim())}
            maxLength={7}
            className="max-w-36 font-mono"
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("preview")}</span>
        <div className="grid grid-cols-2 gap-3">
          {(["light", "dark"] as const).map((mode) => (
            <div key={mode} className="overflow-hidden rounded-lg border" style={{ backgroundColor: mode === "light" ? "#FFFFFF" : "#141414" }}>
              <div className="flex items-center gap-2 p-3" style={{ backgroundColor: palette[mode].brand, color: palette[mode].onBrand }}>
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- uploaded logo preview
                  <img src={logo} alt="" className="size-7 rounded-md bg-white object-cover" />
                ) : (
                  <span className="flex size-7 items-center justify-center rounded-full bg-black/15 text-sm font-bold">{name.trim().charAt(0) || "؟"}</span>
                )}
                <span className="truncate text-sm font-bold">{name || t("nameAr")}</span>
              </div>
              <p className="p-2 text-xs" style={{ color: mode === "light" ? "#1A1A1A" : "#F2F2F2" }}>
                {t(mode === "light" ? "previewLight" : "previewDark")}
              </p>
            </div>
          ))}
        </div>
      </div>

      <Field id="defaultLocale" label={t("defaultLocale")}>
        <NativeSelect id="defaultLocale" name="defaultLocale" defaultValue={values.defaultLocale}>
          <option value="ar">{t("localeAr")}</option>
          <option value="en">{t("localeEn")}</option>
        </NativeSelect>
      </Field>

      <FormError error={state?.error} />
      <SaveStatus ok={state?.ok} />
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
