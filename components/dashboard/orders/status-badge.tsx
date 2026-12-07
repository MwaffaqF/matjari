import { getTranslations } from "next-intl/server";
import type { OrderStatus } from "@/server/orders/manage";
import { cn } from "@/lib/utils";

const TONES: Record<OrderStatus, string> = {
  new: "bg-accent text-accent-foreground",
  confirmed: "bg-primary/10 text-link dark:bg-accent/15",
  preparing: "bg-primary/10 text-link dark:bg-accent/15",
  out_for_delivery: "bg-primary/10 text-link dark:bg-accent/15",
  ready_for_pickup: "bg-primary/10 text-link dark:bg-accent/15",
  completed: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/10 text-destructive",
};

export async function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = await getTranslations("orders.status");
  return <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[status], className)}>{t(status)}</span>;
}
