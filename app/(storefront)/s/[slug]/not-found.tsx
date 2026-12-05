import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatusScreen } from "@/components/storefront/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { env } from "@/server/env";

export default async function StoreNotFound() {
  const t = await getTranslations();
  const scheme = env.NODE_ENV === "production" ? "https" : "http";
  return (
    <StatusScreen icon={<SearchX />} title={t("storefront.notFoundTitle")} body={t("storefront.notFoundBody")}>
      <a href={`${scheme}://${env.ROOT_DOMAIN}`} className={buttonVariants({ variant: "outline", className: "mt-2" })}>
        {t("common.backToSite")}
      </a>
    </StatusScreen>
  );
}
