import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoutButton } from "@/components/logout-button";
import { Card, CardTitle } from "@/components/ui/card";
import { requireStoreAccess } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

export default async function MorePage() {
  const { user, member } = await requireStoreAccess();
  const [t, locale] = await Promise.all([getTranslations("dashboard"), getLocale()]);
  const Chevron = locale === "ar" ? ChevronLeft : ChevronRight;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">{t("more")}</h1>
      {member.role === "owner" ? (
        <a href={sectionPath("dashboard", "/more/settings")} className="flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-3 hover:bg-muted">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-link">
            <Settings aria-hidden className="size-5" />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="font-medium">{t("settings")}</span>
            <span className="text-sm text-muted-foreground">{t("settingsHint")}</span>
          </span>
          <Chevron aria-hidden className="size-4 text-muted-foreground" />
        </a>
      ) : null}
      <Card>
        <CardTitle className="text-base">{t("account")}</CardTitle>
        <p className="font-medium">{user.name}</p>
        <p dir="ltr" className="self-start text-sm text-muted-foreground">
          {user.email ?? user.phone}
        </p>
        <LogoutButton section="dashboard" />
      </Card>
    </div>
  );
}
