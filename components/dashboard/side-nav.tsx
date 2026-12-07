"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Wordmark } from "@/components/brand/wordmark";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, NewBadge, isActive, navHref } from "./nav-items";

/** Side bar for screens of 1024px and wider. */
export function SideNav({ storeName, basePath, newOrders = 0 }: { storeName: string; basePath: string; newOrders?: number }) {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 border-e bg-card p-4 lg:flex">
      <Wordmark className="px-3" />
      <div className="truncate px-3 font-heading text-sm font-medium text-muted-foreground">{storeName}</div>
      <nav aria-label={t("navLabel")}>
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, key, icon: Icon }) => {
            const active = isActive(pathname, basePath, href);
            return (
              <li key={key}>
                <Link
                  href={navHref(basePath, href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm",
                    active ? "bg-primary/10 font-bold text-link dark:bg-accent/15" : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  <span className="flex-1">{t(key)}</span>
                  {key === "orders" && newOrders > 0 ? <NewBadge count={newOrders} label={t("newOrders", { count: newOrders })} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
