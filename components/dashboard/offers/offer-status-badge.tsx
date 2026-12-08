import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import type { OfferListStatus } from "@/server/offers/offers";

const TONES: Record<OfferListStatus, string> = {
  running: "bg-accent text-accent-foreground",
  scheduled: "bg-primary/10 text-link dark:bg-accent/15",
  paused: "bg-muted text-muted-foreground",
  ended: "bg-muted text-muted-foreground",
};

export async function OfferStatusBadge({ status }: { status: OfferListStatus }) {
  const t = await getTranslations("offers.status");
  return <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[status])}>{t(status)}</span>;
}
