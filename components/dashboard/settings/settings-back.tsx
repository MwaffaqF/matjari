import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { sectionPath } from "@/server/routing/urls";

/** Back link to the settings hub; the chevron follows the reading direction. */
export async function SettingsBack() {
  const [t, locale] = await Promise.all([getTranslations("settings"), getLocale()]);
  const Icon = locale === "ar" ? ChevronRight : ChevronLeft;
  return (
    <a href={sectionPath("dashboard", "/more/settings")} className="flex min-h-11 items-center gap-1 self-start text-sm font-medium text-link">
      <Icon aria-hidden className="size-4" />
      {t("back")}
    </a>
  );
}
