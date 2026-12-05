import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";

/** Full-screen message used for the storefront's coming-soon, unavailable and not-found states. */
export function StatusScreen({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader>
        <span aria-hidden />
      </PageHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-3 px-4 py-10 text-center">
        <div className="text-muted-foreground [&_svg]:size-12">{icon}</div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{body}</p>
        {children}
      </main>
    </div>
  );
}
