"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";

export function LoginForm({ action, footer }: { action: (formData: FormData) => Promise<FormState>; footer?: ReactNode }) {
  const t = useTranslations("auth");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="identifier" label={t("identifier")}>
        <Input id="identifier" name="identifier" autoComplete="username" inputMode="email" dir="ltr" required className="text-start" />
      </Field>
      <Field id="password" label={t("password")}>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{t("loginSubmit")}</SubmitButton>
      {footer}
    </form>
  );
}
