import { useTranslations } from "next-intl";
import { LogoMark } from "@/components/brand/logo-mark";
import { cn } from "@/lib/utils";

/** Logo mark followed by the brand name in the heading font. */
export function Wordmark({ className }: { className?: string }) {
  const t = useTranslations("common");
  return (
    <span className={cn("inline-flex items-center gap-2 font-heading text-lg font-bold", className)}>
      <LogoMark />
      <span>{t("appName")}</span>
    </span>
  );
}
