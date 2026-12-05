import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";

/** Phone-first frame for the login, signup, password and request screens. */
export async function AuthShell({ children, title }: { children: ReactNode; title?: string }) {
  const t = await getTranslations("common");
  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader>{title ?? t("appName")}</PageHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-6">{children}</main>
    </div>
  );
}
