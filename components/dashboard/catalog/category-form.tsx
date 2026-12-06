"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { FormError } from "@/components/form/form-error";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FormState } from "@/lib/form-state";

/** Add (or rename) a category. Clears itself after a successful add. */
export function CategoryForm({
  action,
  parents,
  initial,
  submitLabel,
}: {
  action: (fd: FormData) => Promise<FormState>;
  parents: { id: string; name: string }[];
  initial?: { id: string; nameAr: string; nameEn: string; parentId: string | null; visible: boolean };
  submitLabel: string;
}) {
  const t = useTranslations("catalog");
  const form = useRef<HTMLFormElement>(null);
  const { state, pending, onSubmit } = useServerForm(async (fd) => {
    const res = await action(fd);
    if (res?.ok && !initial) form.current?.reset();
    return res;
  });
  const prefix = initial ? `cat-${initial.id}` : "cat-new";
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <label htmlFor={`${prefix}-nameAr`} className="text-sm font-medium">{t("categoryName")}</label>
      <Input id={`${prefix}-nameAr`} name="nameAr" required maxLength={60} defaultValue={initial?.nameAr} />
      <label htmlFor={`${prefix}-nameEn`} className="text-sm font-medium">{t("categoryNameEn")}</label>
      <Input id={`${prefix}-nameEn`} name="nameEn" dir="ltr" maxLength={60} defaultValue={initial?.nameEn} />
      <label htmlFor={`${prefix}-parent`} className="text-sm font-medium">{t("parentCategory")}</label>
      <NativeSelect id={`${prefix}-parent`} name="parentId" defaultValue={initial?.parentId ?? ""}>
        <option value="">{t("noParent")}</option>
        {parents
          .filter((p) => p.id !== initial?.id)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </NativeSelect>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="visible" defaultChecked={initial?.visible ?? true} className="size-5 accent-[var(--primary)]" />
        <span>{t("visible")}</span>
      </label>
      <FormError error={state?.error} />
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
