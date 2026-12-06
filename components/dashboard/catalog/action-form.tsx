"use client";

import type { ReactNode } from "react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import type { ErrorKey, FormState } from "@/lib/form-state";

/** Small inline form posting hidden fields to a server action, showing a translated error if any. */
export function ActionForm({
  action,
  fields,
  children,
  className,
  confirmMessage,
}: {
  action: (fd: FormData) => Promise<FormState>;
  fields: Record<string, string>;
  children: ReactNode;
  className?: string;
  /** Asks before submitting (destructive actions). */
  confirmMessage?: string;
}) {
  const [error, setError] = useState<ErrorKey>();
  const [pending, start] = useTransition();
  return (
    <form
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const res = await action(fd);
          setError(res?.error);
        });
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <FormError error={error} />
    </form>
  );
}
