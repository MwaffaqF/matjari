import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

const TONES = {
  pending: "bg-accent text-accent-foreground",
  active: "bg-primary/10 text-link dark:bg-accent/15",
  rejected: "bg-muted text-muted-foreground",
  suspended: "bg-destructive/10 text-destructive",
} as const;

export async function StoreStatusBadge({ status }: { status: keyof typeof TONES }) {
  const t = await getTranslations("admin.storeStatus");
  return <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[status])}>{t(status)}</span>;
}
