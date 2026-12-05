"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

type Props = {
  storeId: string;
  storeName: string;
  idPrefix: string;
  approve: (storeId: string) => Promise<FormState>;
  reject: (storeId: string, formData: FormData) => Promise<FormState>;
};

/** Approve button and reject-with-reason dialog for one pending request (admins only). */
export function RequestActions({ storeId, storeName, idPrefix, approve, reject }: Props) {
  const t = useTranslations("admin");
  const [state, setState] = useState<FormState>();
  const [rejectState, setRejectState] = useState<FormState>();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const reasonId = `${idPrefix}-reason-${storeId}`;

  const onApprove = () =>
    startTransition(async () => {
      const result = await approve(storeId);
      startTransition(() => setState(result));
    });

  const onReject = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await reject(storeId, formData);
      startTransition(() => {
        setRejectState(result);
        if (result?.ok) setOpen(false);
      });
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button type="button" onClick={onApprove} disabled={pending} className="flex-1">
          <Check aria-hidden />
          {t("approve")}
        </Button>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setRejectState(undefined);
          }}
        >
          <DialogTrigger asChild>
            <Button type="button" variant="outline" disabled={pending} className="flex-1">
              <X aria-hidden />
              {t("reject")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>{t("rejectTitle", { store: storeName })}</DialogTitle>
            <DialogDescription>{t("rejectDescription")}</DialogDescription>
            <form onSubmit={onReject} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-2">
                <Label htmlFor={reasonId}>{t("rejectReason")}</Label>
                <Textarea id={reasonId} name="reason" required maxLength={500} rows={4} />
              </div>
              <FormError error={rejectState?.error} />
              <div className="flex gap-2">
                <Button type="submit" variant="destructive" disabled={pending} className="flex-1">
                  {t("rejectConfirm")}
                </Button>
                <DialogClose asChild>
                  <Button type="button" variant="outline" className="flex-1">
                    {t("cancel")}
                  </Button>
                </DialogClose>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <FormError error={state?.error} />
    </div>
  );
}
