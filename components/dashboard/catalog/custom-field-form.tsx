"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { FormError } from "@/components/form/form-error";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export function CustomFieldForm({ productTypeId, action }: { productTypeId: string; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("catalog");
  const form = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState("text");
  const { state, pending, onSubmit } = useServerForm(async (fd) => {
    const res = await action(fd);
    if (res?.ok) {
      form.current?.reset();
      setKind("text");
    }
    return res;
  });
  const p = `cf-${productTypeId}`;
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="productTypeId" value={productTypeId} />
      <label htmlFor={`${p}-labelAr`} className="text-sm font-medium">{t("fieldLabel")}</label>
      <Input id={`${p}-labelAr`} name="labelAr" required maxLength={40} />
      <label htmlFor={`${p}-labelEn`} className="text-sm font-medium">{t("fieldLabelEn")}</label>
      <Input id={`${p}-labelEn`} name="labelEn" dir="ltr" maxLength={40} />
      <label htmlFor={`${p}-kind`} className="text-sm font-medium">{t("fieldKind")}</label>
      <NativeSelect id={`${p}-kind`} name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        {(["text", "number", "select", "multi_select"] as const).map((k) => (
          <option key={k} value={k}>
            {t(`kinds.${k}`)}
          </option>
        ))}
      </NativeSelect>
      {kind === "select" || kind === "multi_select" ? (
        <>
          <label htmlFor={`${p}-options`} className="text-sm font-medium">{t("fieldOptions")}</label>
          <Textarea id={`${p}-options`} name="options" rows={4} />
        </>
      ) : null}
      <FormError error={state?.error} />
      <Button type="submit" disabled={pending} aria-busy={pending}>{t("addField")}</Button>
    </form>
  );
}
