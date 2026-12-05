import { Ellipsis, House, Package, ShoppingBag, Tag, type LucideIcon } from "lucide-react";

export type NavKey = "home" | "orders" | "products" | "offers" | "more";

export const NAV_ITEMS: { href: string; key: NavKey; icon: LucideIcon }[] = [
  { href: "/", key: "home", icon: House },
  { href: "/orders", key: "orders", icon: ShoppingBag },
  { href: "/products", key: "products", icon: Package },
  { href: "/offers", key: "offers", icon: Tag },
  { href: "/more", key: "more", icon: Ellipsis },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
