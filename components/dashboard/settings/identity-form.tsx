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
import { ACCENT_PRESETS, BRAND_PRESETS, DEFAULT_STORE_ACCENT, DEFAULT_STORE_BRAND, HEX_COLOR, deriveBrandPalette } from "@/server/lib/color";
import { SaveStatus } from "./save-status";

export type IdentityValues = {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  primaryColor: string | null;
  accentColor: string | null;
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
  const [accent, setAccent] = useState(values.accentColor ?? DEFAULT_STORE_ACCENT);
  const valid = HEX_COLOR.test(color);
  const accentValid = HEX_COLOR.test(accent);
  const palette = deriveBrandPalette(valid ? color : DEFAULT_STORE_BRAND, accentValid ? accent : DEFAULT_STORE_ACCENT);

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

      <ColorChooser
        name="primaryColor"
        legend={t("brandColor")}
        hint={t("brandColorHint")}
        presets={BRAND_PRESETS.map((p) => ({ hex: p.hex, label: t(`presets.${p.key}`) }))}
        value={color}
        fallback={DEFAULT_STORE_BRAND}
        onChange={setColor}
        customLabel={t("customColor")}
      />
      <ColorChooser
        name="accentColor"
        legend={t("accentColor")}
        hint={t("accentColorHint")}
        presets={ACCENT_PRESETS.map((p) => ({ hex: p.hex, label: t(`accentPresets.${p.key}`) }))}
        value={accent}
        fallback={DEFAULT_STORE_ACCENT}
        onChange={setAccent}
        customLabel={t("customAccent")}
      />

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("preview")}</span>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["light", "dark"] as const).map((mode) => {
            const p = palette[mode];
            return (
              <div key={mode} className="overflow-hidden rounded-lg border" style={{ backgroundColor: palette.surfaces[mode].page }} data-testid={`preview-${mode}`}>
                <div className="flex items-center gap-2 p-3" style={{ backgroundColor: p.header, color: p.onHeader }}>
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- uploaded logo preview
                    <img src={logo} alt="" className="size-7 rounded-md bg-white object-cover" />
                  ) : (
                    <span className="flex size-7 items-center justify-center rounded-full bg-black/15 text-sm font-bold">{name.trim().charAt(0) || "؟"}</span>
                  )}
                  <span className="truncate text-sm font-bold">{name || t("nameAr")}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 p-3" style={{ color: palette.surfaces[mode].foreground }}>
                  <span className="rounded-full px-3 py-1 text-xs font-medium" style={{ backgroundColor: p.accent, color: p.onAccent }}>
                    {t("previewChip")}
                  </span>
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: p.accent, color: p.onAccent }} dir="ltr">
                    -20%
                  </span>
                  <span className="rounded-md px-3 py-1.5 text-xs font-medium" style={{ backgroundColor: p.brand, color: p.onBrand }}>
                    {t("previewButton")}
                  </span>
                  <span className="w-full text-xs opacity-80">{t(mode === "light" ? "previewLight" : "previewDark")}</span>
                </div>
              </div>
            );
          })}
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

/** Preset swatches plus a custom colour (picker and hex field) for one store colour. */
function ColorChooser({
  name,
  legend,
  hint,
  presets,
  value,
  fallback,
  onChange,
  customLabel,
}: {
  name: string;
  legend: string;
  hint: string;
  presets: { hex: string; label: string }[];
  value: string;
  fallback: string;
  onChange: (hex: string) => void;
  customLabel: string;
}) {
  const valid = HEX_COLOR.test(value);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <div className="grid grid-cols-4 gap-3">
        {presets.map((p) => {
          const selected = value.toUpperCase() === p.hex;
          return (
            <button
              key={p.hex}
              type="button"
              onClick={() => onChange(p.hex)}
              aria-pressed={selected}
              className="flex flex-col items-center gap-1 rounded-md p-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className="flex size-11 items-center justify-center rounded-full border border-black/10 ring-offset-2 ring-offset-background dark:border-white/20"
                style={{ backgroundColor: p.hex, color: deriveBrandPalette(p.hex).light.onBrand, boxShadow: selected ? "0 0 0 3px var(--ring)" : undefined }}
              >
                {selected ? <Check aria-hidden className="size-5" /> : null}
              </span>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label={customLabel}
          value={valid ? value : fallback}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-11 w-14 cursor-pointer rounded-md border border-input bg-card p-1"
        />
        <Input
          name={name}
          dir="ltr"
          aria-label={customLabel}
          aria-invalid={!valid}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          maxLength={7}
          className="max-w-36 font-mono"
        />
      </div>
    </fieldset>
  );
}
