"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";
import { SOCIAL_NETWORKS, type SocialNetwork } from "@/server/lib/social";
import { SaveStatus } from "./save-status";

export type ContactValues = {
  contactPhone: string;
  whatsappNumber: string;
  email: string;
  addressAr: string;
  addressEn: string;
  mapUrl: string;
  socialLinks: Partial<Record<SocialNetwork, string>>;
  services: { ar: string; en?: string }[];
};

const MAX_SERVICES = 12;

export function ContactForm({ values, action }: { values: ContactValues; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("settings");
  const { state, pending, onSubmit } = useServerForm(action);
  const [services, setServices] = useState(values.services.length ? values.services : [{ ar: "" }]);
  const [nextKey, setNextKey] = useState(services.length);
  const [keys, setKeys] = useState(() => services.map((_, i) => i));

  const add = () => {
    if (services.length >= MAX_SERVICES) return;
    setServices([...services, { ar: "" }]);
    setKeys([...keys, nextKey]);
    setNextKey(nextKey + 1);
  };
  const remove = (index: number) => {
    setServices(services.filter((_, i) => i !== index));
    setKeys(keys.filter((_, i) => i !== index));
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <Field id="contactPhone" label={t("contactPhone")}>
        <Input id="contactPhone" name="contactPhone" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" defaultValue={values.contactPhone} />
      </Field>
      <Field id="whatsappNumber" label={t("whatsappNumber")}>
        <Input id="whatsappNumber" name="whatsappNumber" type="tel" dir="ltr" inputMode="tel" defaultValue={values.whatsappNumber} />
      </Field>
      <Field id="email" label={t("email")}>
        <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" defaultValue={values.email} />
      </Field>
      <Field id="addressAr" label={t("addressAr")}>
        <Input id="addressAr" name="addressAr" maxLength={200} defaultValue={values.addressAr} />
      </Field>
      <Field id="addressEn" label={t("addressEn")}>
        <Input id="addressEn" name="addressEn" dir="ltr" maxLength={200} defaultValue={values.addressEn} />
      </Field>
      <Field id="mapUrl" label={t("mapUrl")}>
        <Input id="mapUrl" name="mapUrl" type="url" dir="ltr" inputMode="url" defaultValue={values.mapUrl} />
      </Field>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">{t("social")}</legend>
        <p className="text-sm text-muted-foreground">{t("socialHint")}</p>
        {SOCIAL_NETWORKS.map((n) => (
          <Field key={n} id={`social_${n}`} label={t(`networks.${n}`)}>
            <Input id={`social_${n}`} name={`social_${n}`} dir="ltr" defaultValue={values.socialLinks[n] ?? ""} />
          </Field>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">{t("services")}</legend>
        <p className="text-sm text-muted-foreground">{t("servicesHint")}</p>
        {services.map((s, i) => (
          <div key={keys[i]} className="flex flex-col gap-2 rounded-lg border p-3">
            <Input name="serviceAr" aria-label={t("serviceAr")} placeholder={t("serviceAr")} maxLength={60} defaultValue={s.ar} />
            <div className="flex gap-2">
              <Input name="serviceEn" dir="ltr" aria-label={t("serviceEn")} placeholder={t("serviceEn")} maxLength={60} defaultValue={s.en ?? ""} />
              <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={t("removeService")} onClick={() => remove(i)}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </div>
        ))}
        {services.length < MAX_SERVICES ? (
          <Button type="button" variant="outline" className="h-11 self-start" onClick={add}>
            <Plus aria-hidden />
            {t("addService")}
          </Button>
        ) : null}
      </fieldset>

      <FormError error={state?.error} />
      <SaveStatus ok={state?.ok} />
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
