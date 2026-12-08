"use client";

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey } from "@/lib/form-state";

/** Resets an account's password and shows the temporary one to pass on to its owner. */
export function ResetPassword({ userId, name, action }: { userId: string; name: string; action: (userId: string) => Promise<{ password: string } | { error: ErrorKey }> }) {
  const t = useTranslations("admin");
  const [result, setResult] = useState<{ password: string } | { error: ErrorKey }>();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(t("resetConfirm", { name }))) return;
          start(async () => setResult(await action(userId)));
        }}
      >
        <KeyRound aria-hidden />
        {t("resetPassword")}
      </Button>
      {result && "password" in result ? (
        <p role="status" className="rounded-md border bg-muted p-2 text-sm">
          {t("tempPassword")} <span dir="ltr" className="select-all font-mono font-bold" data-testid="temp-password">{result.password}</span>
        </p>
      ) : null}
      <FormError error={result && "error" in result ? result.error : undefined} />
    </div>
  );
}
