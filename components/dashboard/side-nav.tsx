"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, isActive } from "./nav-items";

/** Side bar for screens of 1024px and wider. */
export function SideNav({ storeName }: { storeName: string }) {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 border-e p-4 lg:flex">
      <div className="truncate px-3 text-lg font-bold">{storeName}</div>
      <nav aria-label={t("navLabel")}>
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, key, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm",
                    active ? "bg-accent font-bold text-accent-foreground" : "text-muted-foreground hover:bg-accent/60",
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  {t(key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
