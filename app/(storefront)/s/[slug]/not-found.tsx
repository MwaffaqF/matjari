import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatusScreen } from "@/components/storefront/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { sectionUrl } from "@/server/routing/urls";

export default async function StoreNotFound() {
  const t = await getTranslations();
  return (
    <StatusScreen icon={<SearchX />} title={t("storefront.notFoundTitle")} body={t("storefront.notFoundBody")}>
      <a href={sectionUrl("marketing", "/")} className={buttonVariants({ variant: "outline", className: "mt-2" })}>
        {t("common.backToSite")}
      </a>
    </StatusScreen>
  );
}
