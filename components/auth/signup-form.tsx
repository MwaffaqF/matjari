"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FormState } from "@/lib/form-state";

type Props = {
  action: (formData: FormData) => Promise<FormState>;
  countries: { isoCode: string; label: string }[];
  defaultCountry: string;
  loginHref: string;
};

export function SignupForm({ action, countries, defaultCountry, loginHref }: Props) {
  const t = useTranslations("auth");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="name" label={t("name")}>
        <Input id="name" name="name" autoComplete="name" required maxLength={80} />
      </Field>
      <Field id="identifier" label={t("identifier")}>
        <Input id="identifier" name="identifier" autoComplete="username" inputMode="text" dir="ltr" required className="text-start" />
      </Field>
      <Field id="password" label={t("password")} hint={t("passwordHint")}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required aria-describedby="password-hint" />
      </Field>
      <Field id="countryIso" label={t("country")}>
        <NativeSelect id="countryIso" name="countryIso" defaultValue={defaultCountry}>
          {countries.map((c) => (
            <option key={c.isoCode} value={c.isoCode}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{t("signupSubmit")}</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        {t("haveAccount")}{" "}
        <Link href={loginHref} className="font-medium text-link underline underline-offset-4">
          {t("loginLink")}
        </Link>
      </p>
    </form>
  );
}
