"use client";

import { Check, Copy, MessageCircle, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { whatsappShareUrl } from "@/lib/share";

export type StaffRow = { userId: string; role: "owner" | "staff"; name: string; contact: string; pendingFirstLogin: boolean };
type AddResult = { ok: true; name: string; identifier: string; tempPassword: string | null } | { ok: false; error: ErrorKey };

function CopyButton({ value }: { value: string }) {
  const t = useTranslations("settings");
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{done ? t("copied") : t("copy")}</span>
    </Button>
  );
}

export function StaffManager({
  rows,
  limit,
  storeName,
  loginUrl,
  addAction,
  removeAction,
}: {
  rows: StaffRow[];
  limit: number;
  storeName: string;
  loginUrl: string;
  addAction: (fd: FormData) => Promise<AddResult>;
  removeAction: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("settings");
  const [error, setError] = useState<ErrorKey>();
  const [added, setAdded] = useState<Extract<AddResult, { ok: true }>>();
  const [pending, start] = useTransition();
  const canAdd = rows.length < limit;

  const onAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    start(async () => {
      const result = await addAction(fd);
      if (result.ok) {
        setError(undefined);
        setAdded(result);
        form.reset();
      } else setError(result.error);
    });
  };

  const invite = added
    ? added.tempPassword
      ? t("staffInvite", { name: added.name, store: storeName, url: loginUrl, identifier: added.identifier, password: added.tempPassword })
      : t("staffInviteExisting", { name: added.name, store: storeName, url: loginUrl })
    : "";

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">{t("staffLimit", { count: rows.length, limit })}</p>
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {rows.map((r) => (
          <li key={r.userId} className="flex items-center gap-3 px-4 py-3">
            <span className="flex flex-1 flex-col">
              <span className="font-medium">{r.name}</span>
              <span dir="ltr" className="self-start text-sm text-muted-foreground">{r.contact}</span>
              {r.pendingFirstLogin ? <span className="text-xs text-muted-foreground">{t("pendingFirstLogin")}</span> : null}
            </span>
            <span className="rounded-full bg-badge px-2.5 py-1 text-xs text-badge-foreground">{r.role === "owner" ? t("owner") : t("staffRole")}</span>
            {r.role === "staff" ? (
              <Dialog>
                <DialogTrigger asChild>
                  <Button type="button" variant="outline">{t("remove")}</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogTitle>{t("remove")}</DialogTitle>
                  <DialogDescription>{t("removeConfirm", { name: r.name })}</DialogDescription>
                  <form
                    action={async (fd) => {
                      const res = await removeAction(fd);
                      if (res?.error) setError(res.error);
                    }}
                    className="flex justify-end gap-2"
                  >
                    <input type="hidden" name="userId" value={r.userId} />
                    <DialogClose asChild>
                      <Button type="button" variant="outline">{t("cancel")}</Button>
                    </DialogClose>
                    <Button type="submit" variant="destructive">{t("remove")}</Button>
                  </form>
                </DialogContent>
              </Dialog>
            ) : null}
          </li>
        ))}
      </ul>

      {canAdd ? (
        <form onSubmit={onAdd} className="flex flex-col gap-4 rounded-xl border bg-card p-4" noValidate>
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
            <UserPlus aria-hidden className="size-5" />
            {t("addStaff")}
          </h2>
          <Field id="staff-name" label={t("staffName")}>
            <Input id="staff-name" name="name" required maxLength={80} />
          </Field>
          <Field id="staff-identifier" label={t("staffIdentifier")}>
            <Input id="staff-identifier" name="identifier" dir="ltr" required autoComplete="off" />
          </Field>
          <FormError error={error} />
          <SubmitButton pending={pending}>{t("addStaff")}</SubmitButton>
        </form>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">{t("limitUpgrade")}</p>
          <FormError error={error} />
        </div>
      )}

      <Dialog open={added !== undefined} onOpenChange={(open) => !open && setAdded(undefined)}>
        <DialogContent>
          {added ? (
            <>
              <DialogTitle>{t("tempPasswordTitle", { name: added.name })}</DialogTitle>
              <DialogDescription>{added.tempPassword ? t("tempPasswordBody") : t("existingAccountBody")}</DialogDescription>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground">{t("loginLink")}</span>
                  <span dir="ltr" className="break-all font-mono text-sm">{loginUrl}</span>
                </div>
                {added.tempPassword ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
                    <span className="flex flex-col">
                      <span className="text-sm text-muted-foreground">{t("tempPassword")}</span>
                      <span dir="ltr" data-testid="temp-password" className="font-mono text-lg font-bold tracking-wider">{added.tempPassword}</span>
                    </span>
                    <CopyButton value={added.tempPassword} />
                  </div>
                ) : null}
                <a href={whatsappShareUrl(invite)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "default" })}>
                  <MessageCircle aria-hidden />
                  {t("sendWhatsapp")}
                </a>
                <DialogClose asChild>
                  <Button type="button" variant="outline">{t("done")}</Button>
                </DialogClose>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
