import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { PageHeader } from "@/components/page-header";

/** Phone-first frame for the login, signup, password and request screens. */
export async function AuthShell({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader>
        <span className="flex items-center gap-3">
          <Wordmark />
          {title ? <span className="rounded-full bg-badge px-3 py-1 text-xs font-medium text-badge-foreground">{title}</span> : null}
        </span>
      </PageHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">{children}</main>
    </div>
  );
}
