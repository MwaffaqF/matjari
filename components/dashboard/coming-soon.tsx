import { Hourglass } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { NavKey } from "./nav-items";

export async function ComingSoon({ section }: { section: NavKey }) {
  const t = await getTranslations("dashboard");
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t(section)}</h1>
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card p-8 text-center">
        <Hourglass aria-hidden className="size-8 text-muted-foreground" />
        <p className="text-lg font-medium">{t("comingSoon")}</p>
        <p className="text-sm text-muted-foreground">{t("comingSoonBody")}</p>
      </div>
    </section>
  );
}
