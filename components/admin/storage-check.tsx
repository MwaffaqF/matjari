"use client";

import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { StorageCheck as Result } from "@/server/storage/health";

export function StorageCheck({ action }: { action: () => Promise<Result> }) {
  const t = useTranslations("admin");
  const [result, setResult] = useState<Result>();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => setResult(await action()))}>
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {t("storageCheckRun")}
      </Button>
      <div role="status" aria-live="polite" className="empty:hidden">
        {result?.ok ? (
          <p className="flex items-center gap-2 text-sm font-medium text-link">
            <CircleCheck aria-hidden className="size-4" />
            {t("storageOk", { driver: result.driver })}
          </p>
        ) : result ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t(result.code === "storage_not_configured" ? "storageNotConfigured" : "storageFailed")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
