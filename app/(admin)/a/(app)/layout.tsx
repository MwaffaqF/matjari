import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { LogoutButton } from "@/components/logout-button";
import { PageHeader } from "@/components/page-header";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requirePlatformRole("support");
  const t = await getTranslations("admin");
  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader>
        <span className="flex items-center gap-3">
          <Wordmark />
          <span className="rounded-full bg-badge px-3 py-1 text-xs font-medium text-badge-foreground">{t("title")}</span>
        </span>
      </PageHeader>
      <div className="flex items-center justify-between gap-2 border-b bg-card px-4 py-2">
        <nav aria-label={t("navLabel")}>
          <ul className="flex flex-wrap gap-1">
            <li>
              <Link href={sectionPath("admin", "/")} className="flex min-h-11 items-center rounded-md px-3 text-sm hover:bg-muted">
                {t("overview")}
              </Link>
            </li>
            {(user.platformRole === "admin" ? (["requests", "stores", "accounts", "audit", "settings"] as const) : (["requests", "stores", "accounts"] as const)).map((key) => (
              <li key={key}>
                <Link href={sectionPath("admin", `/${key}`)} className="flex min-h-11 items-center rounded-md px-3 text-sm hover:bg-muted">
                  {t(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <LogoutButton section="admin" />
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
