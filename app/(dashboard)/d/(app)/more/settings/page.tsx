import { ChevronLeft, ChevronRight, Palette, Phone, Truck, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireStoreAccess } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

const ITEMS = [
  { key: "identity", icon: Palette },
  { key: "contact", icon: Phone },
  { key: "delivery", icon: Truck },
  { key: "staff", icon: Users },
] as const;

export default async function SettingsPage() {
  await requireStoreAccess({ roles: ["owner"] });
  const [t, locale] = await Promise.all([getTranslations("settings"), getLocale()]);
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
      <ul className="flex flex-col overflow-hidden rounded-xl border bg-card">
        {ITEMS.map(({ key, icon: Icon }) => (
          <li key={key} className="border-b last:border-b-0">
            <a href={sectionPath("dashboard", `/more/settings/${key}`)} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-link">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="flex flex-1 flex-col">
                <span className="font-medium">{t(key)}</span>
                <span className="text-sm text-muted-foreground">{t(`${key}Hint`)}</span>
              </span>
              <Chevron aria-hidden className="size-4 text-muted-foreground" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
