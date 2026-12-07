"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ActionForm } from "@/components/dashboard/catalog/action-form";
import { Field } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

/** "Cancel order" opens a short form that asks for the reason. */
export function CancelOrder({ orderId, action }: { orderId: string; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("orders");
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="outline" className="text-destructive" onClick={() => setOpen(true)}>
        {t("cancelOrder")}
      </Button>
    );
  }
  return (
    <ActionForm action={action} fields={{ orderId, to: "cancelled" }} className="flex flex-col gap-3 rounded-xl border p-3">
      <Field id="cancel-reason" label={t("cancelReason")}>
        <Textarea id="cancel-reason" name="reason" rows={2} maxLength={300} required minLength={2} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="destructive">
          {t("confirmCancel")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("keepOrder")}
        </Button>
      </div>
    </ActionForm>
  );
}
