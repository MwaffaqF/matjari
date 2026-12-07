import { Ellipsis, House, Package, ShoppingBag, Tag, type LucideIcon } from "lucide-react";
import { joinPath } from "@/server/routing/url-builder";

export type NavKey = "home" | "orders" | "products" | "offers" | "more";

export const NAV_ITEMS: { href: string; key: NavKey; icon: LucideIcon }[] = [
  { href: "/", key: "home", icon: House },
  { href: "/orders", key: "orders", icon: ShoppingBag },
  { href: "/products", key: "products", icon: Package },
  { href: "/offers", key: "offers", icon: Tag },
  { href: "/more", key: "more", icon: Ellipsis },
];

/** Hrefs above are section-relative; `basePath` is the section prefix from the server ("" or "/_dashboard"). */
export function navHref(basePath: string, href: string): string {
  return joinPath(basePath, href);
}

export function isActive(pathname: string, basePath: string, href: string): boolean {
  const full = navHref(basePath, href);
  return href === "/" ? pathname === full : pathname === full || pathname.startsWith(`${full}/`);
}

/** Count of new orders on the Orders tab. */
export function NewBadge({ count, label, className }: { count: number; label: string; className?: string }) {
  return (
    <span
      aria-label={label}
      data-testid="new-orders-badge"
      className={`flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold leading-5 text-accent-foreground ${className ?? ""}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
