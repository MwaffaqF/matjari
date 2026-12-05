"use client";

import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";

/** Polite confirmation after a successful save. */
export function SaveStatus({ ok }: { ok?: boolean }) {
  const t = useTranslations("settings");
  return (
    <div role="status" aria-live="polite" className="empty:hidden">
      {ok ? (
        <p className="flex items-center gap-2 text-sm font-medium text-link">
          <CircleCheck aria-hidden className="size-4" />
          {t("saved")}
        </p>
      ) : null}
    </div>
  );
}
