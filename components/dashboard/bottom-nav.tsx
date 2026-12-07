"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, NewBadge, isActive, navHref } from "./nav-items";

/** Phone tab bar (hidden from 1024px, where the side bar takes over). */
export function BottomNav({ basePath, newOrders = 0 }: { basePath: string; newOrders?: number }) {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("navLabel")}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {NAV_ITEMS.map(({ href, key, icon: Icon }) => {
          const active = isActive(pathname, basePath, href);
          return (
            <li key={key} className="flex-1">
              <Link
                href={navHref(basePath, href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs",
                  active ? "font-bold text-link" : "text-muted-foreground",
                )}
              >
                <span className={cn("relative rounded-full px-4 py-1", active && "bg-primary/10 dark:bg-accent/15")}>
                  <Icon aria-hidden className="size-5" />
                  {key === "orders" && newOrders > 0 ? <NewBadge count={newOrders} label={t("newOrders", { count: newOrders })} className="absolute end-1 -top-1" /> : null}
                </span>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
